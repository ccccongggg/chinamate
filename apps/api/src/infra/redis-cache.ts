/**
 * Redis 缓存 / 会话 / 额度计数适配器（内置 RESP 客户端，零外部依赖）。
 *
 * 降级策略（不阻断主流程）：
 * - 未配置 `REDIS_URL` / `REDIS_HOST`：直接走进程内 Map 内存缓存；
 * - 连接失败或命令异常：标记 degraded，本次进程内回退内存 Map，只记日志不抛崩；
 * - 内存 Map 仅承担兜底，重启即丢，不作为持久层。
 *
 * 说明：本机 pnpm 无法为 redis 依赖创建符号链接（os error 6），故这里用 `node:net`
 * 手写最小 RESP 协议（PING / GET / SETEX / DEL / INCR / EXPIRE），ECS 内网环境直连 DCS。
 */
import net from 'node:net';
import type { AppConfig } from '../config';

interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

type Reply = string | number | null | Reply[];

interface PendingCommand {
  resolve: (reply: Reply) => void;
  reject: (error: Error) => void;
}

/** RESP 序列化：命令数组 → 协议字节。 */
function encodeCommand(args: string[]): Buffer {
  const head = `*${args.length}\r\n`;
  const body = args.map((arg) => `$${Buffer.byteLength(arg)}\r\n${arg}\r\n`).join('');
  return Buffer.from(head + body);
}

/** 从缓冲区解析一条完整回复；返回 `{ reply, remaining }`，不足时 `reply=null`。 */
function parseReply(buffer: Buffer): { reply: Reply | null; remaining: Buffer } {
  let offset = 0;

  const readLine = (): string | null => {
    const idx = buffer.indexOf('\r\n', offset);
    if (idx < 0) return null;
    const line = buffer.slice(offset, idx).toString('utf8');
    offset = idx + 2;
    return line;
  };

  const parse = (): Reply | null => {
    if (offset >= buffer.length) return null;
    const type = buffer.toString('utf8', offset, offset + 1);
    offset += 1;

    if (type === '+') {
      const line = readLine();
      return line === null ? null : line;
    }
    if (type === '-') {
      const line = readLine();
      throw new Error(line === null ? 'redis error' : `redis: ${line}`);
    }
    if (type === ':') {
      const line = readLine();
      return line === null ? null : Number(line);
    }
    if (type === '$') {
      const lenLine = readLine();
      if (lenLine === null) return null;
      const len = Number(lenLine);
      if (len < 0) return null;
      if (offset + len > buffer.length) return null;
      const bulk = buffer.slice(offset, offset + len).toString('utf8');
      offset += len;
      if (buffer.slice(offset, offset + 2).toString('utf8') === '\r\n') offset += 2;
      return bulk;
    }
    if (type === '*') {
      const countLine = readLine();
      if (countLine === null) return null;
      const count = Number(countLine);
      if (count < 0) return null;
      const items: Reply[] = [];
      for (let i = 0; i < count; i += 1) {
        const item = parse();
        if (item === null) return null;
        items.push(item);
      }
      return items;
    }
    throw new Error(`redis: unsupported reply type "${type}"`);
  };

  const reply = parse();
  return { reply, remaining: buffer.slice(offset) };
}

function parseRedisUrl(url: string): { host: string; port: number; password: string | null } | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'redis:') return null;
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 6379),
      password: parsed.password ? decodeURIComponent(parsed.password) : null,
    };
  } catch {
    return null;
  }
}

export class RedisCache {
  private readonly enabled: boolean;
  private readonly ttlSeconds: number;
  private readonly host: string;
  private readonly port: number;
  private readonly password: string | null;
  private socket: net.Socket | null = null;
  private degraded = false;
  private connecting: Promise<void> | null = null;
  private readonly pending: PendingCommand[] = [];
  private recvBuffer: Buffer = Buffer.alloc(0);
  private readonly memory = new Map<string, MemoryEntry>();

  constructor(cfg: AppConfig) {
    this.enabled = cfg.redisEnabled;
    this.ttlSeconds = cfg.redisTtlDays * 24 * 60 * 60;

    const fromUrl = cfg.redisUrl !== null ? parseRedisUrl(cfg.redisUrl) : null;
    this.host = fromUrl?.host ?? cfg.redisHost ?? '';
    this.port = fromUrl?.port ?? cfg.redisPort;
    this.password = fromUrl?.password ?? cfg.redisPassword;
  }

  /** Redis 是否可用（启用且未降级）。 */
  get available(): boolean {
    return this.enabled && !this.degraded;
  }

  /** 懒连接；失败进入降级态，后续操作回退内存。 */
  private ensureConnection(): Promise<void> {
    if (!this.enabled) {
      return Promise.resolve();
    }
    if (this.degraded) {
      return Promise.resolve();
    }
    if (this.socket !== null && !this.socket.destroyed) {
      return Promise.resolve();
    }
    if (this.connecting !== null) {
      return this.connecting;
    }

    this.connecting = new Promise<void>((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port });
      socket.setTimeout(5_000);

      socket.on('connect', () => {
        // 连接成功后关闭套接字空闲超时：DCS/云 Redis 会回收空闲连接，
        // 若沿用连接期超时，会把正常空闲误判为故障并永久降级到内存。
        socket.setTimeout(0);
        this.socket = socket;
        const settle = (): void => {
          this.connecting = null;
          resolve();
        };
        // 云 Redis（DCS / ElastiCache 等）默认开启 AUTH：必须**在握手阶段**先认证，
        // 否则后续所有命令都会返回 NOAUTH。这里把 AUTH 排进 pending 队列，
        // 等它的 +OK 回来再放行后续命令。
        if (this.password === null || this.password.length === 0) {
          settle();
          return;
        }
        this.pending.push({
          resolve: () => settle(),
          reject: (error: Error) => {
            this.markDegraded(error);
            reject(error);
          },
        });
        socket.write(encodeCommand(['AUTH', this.password]));
      });

      socket.on('data', (chunk) => {
        this.recvBuffer = Buffer.concat([this.recvBuffer, chunk]);
        this.drainReplies();
      });

      socket.on('error', (error) => {
        this.markDegraded(error);
        reject(error);
      });

      socket.on('close', () => {
        // 连接被对端回收属正常现象：只清掉句柄，让下一次调用重新建连，
        // 不标记 degraded（否则一次空闲回收就会让进程永久退回内存缓存）。
        if (this.socket === socket) {
          this.socket = null;
        }
      });

      socket.on('timeout', () => {
        socket.destroy(new Error('redis connection timeout'));
      });
    });

    return this.connecting;
  }

  private markDegraded(error: Error): void {
    this.degraded = true;
    this.connecting = null;
    console.error(`[cm/redis] degraded to in-memory cache: ${error.message}`);
    const queued = this.pending.splice(0, this.pending.length);
    for (const command of queued) {
      command.reject(error);
    }
  }

  private drainReplies(): void {
    while (this.pending.length > 0) {
      let parsed: { reply: Reply | null; remaining: Buffer };
      try {
        parsed = parseReply(this.recvBuffer);
      } catch (error) {
        const pending = this.pending.shift();
        pending?.reject(error instanceof Error ? error : new Error(String(error)));
        this.recvBuffer = Buffer.alloc(0);
        return;
      }
      if (parsed.reply === null) {
        break;
      }
      this.recvBuffer = parsed.remaining;
      const pending = this.pending.shift();
      pending?.resolve(parsed.reply);
    }
  }

  /** 发送命令；连接/命令失败时抛出，由调用方决定是否回退内存。 */
  private async command(args: string[]): Promise<Reply> {
    await this.ensureConnection();
    if (this.socket === null || this.degraded) {
      throw new Error('redis unavailable (degraded)');
    }
    return new Promise<Reply>((resolve, reject) => {
      this.pending.push({ resolve, reject });
      this.socket!.write(encodeCommand(args), (error) => {
        if (error) {
          const pending = this.pending.pop();
          pending?.reject(error);
        }
      });
    });
  }

  private memoryGet(key: string): string | null {
    const entry = this.memory.get(key);
    if (entry === undefined) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.memory.delete(key);
      return null;
    }
    return entry.value;
  }

  private memorySet(key: string, value: string, ttlSeconds: number): void {
    this.memory.set(key, {
      value,
      expiresAt: ttlSeconds > 0 ? Date.now() + ttlSeconds * 1_000 : null,
    });
  }

  /** 读取 JSON 缓存；Redis 不可用或未命中时返回 null。 */
  async getJson<T>(key: string): Promise<T | null> {
    let raw: string | null = null;
    if (this.available) {
      try {
        const reply = await this.command(['GET', key]);
        raw = typeof reply === 'string' ? reply : null;
      } catch (error) {
        console.error(`[cm/redis] get failed, fallback memory: ${error instanceof Error ? error.message : String(error)}`);
        raw = this.memoryGet(key);
      }
    } else {
      raw = this.memoryGet(key);
    }
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  /** 写入 JSON 缓存（带 TTL，秒）。 */
  async setJson(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    const ttl = ttlSeconds ?? this.ttlSeconds;
    const raw = JSON.stringify(value);
    if (!this.available) {
      this.memorySet(key, raw, ttl);
      return;
    }
    try {
      await this.command(['SET', key, raw, 'EX', String(ttl)]);
    } catch (error) {
      console.error(`[cm/redis] set failed, fallback memory: ${error instanceof Error ? error.message : String(error)}`);
      this.memorySet(key, raw, ttl);
    }
  }

  /** 删除缓存键。 */
  async del(key: string): Promise<void> {
    this.memory.delete(key);
    if (!this.available) return;
    try {
      await this.command(['DEL', key]);
    } catch (error) {
      console.error(`[cm/redis] del failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * 额度计数：INCR，首次写入时设置过期。返回当前计数。
   * Redis 不可用时计数落在进程内 Map（重启归零，仅兜底）。
   */
  async incrWithTtl(key: string, ttlSeconds?: number): Promise<number> {
    const ttl = ttlSeconds ?? this.ttlSeconds;
    if (!this.available) {
      const next = Number(this.memoryGet(key) ?? '0') + 1;
      this.memorySet(key, String(next), ttl);
      return next;
    }
    try {
      const reply = await this.command(['INCR', key]);
      const count = typeof reply === 'number' ? reply : Number(reply);
      if (count === 1) {
        await this.command(['EXPIRE', key, String(ttl)]);
      }
      return count;
    } catch (error) {
      console.error(`[cm/redis] incr failed, fallback memory: ${error instanceof Error ? error.message : String(error)}`);
      const next = Number(this.memoryGet(key) ?? '0') + 1;
      this.memorySet(key, String(next), ttl);
      return next;
    }
  }

  /** 连通性自检：PING 必须回 PONG；不可用返回 false。 */
  async ping(): Promise<boolean> {
    if (!this.available) return false;
    try {
      const reply = await this.command(['PING']);
      return reply === 'PONG';
    } catch (error) {
      console.error(`[cm/redis] ping failed: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  /** 关闭连接（进程退出时调用）。 */
  async close(): Promise<void> {
    if (this.socket !== null && !this.socket.destroyed) {
      this.socket.end();
    }
    this.socket = null;
    this.memory.clear();
  }
}
