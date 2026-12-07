'use client';

import { useEffect, useState } from 'react';
import Box from '@mui/material/Box';

/**
 * 手机外框内的状态栏（仅桌面出现）。
 *
 * 手机上浏览器自带状态栏，这里只在「桌面看到手机模型」时显示，
 * 让外框看起来像一台真机；时间取本地时钟，首帧留空避免水合不一致。
 */
export function StatusBar({ locale }: { locale: string }) {
  const [time, setTime] = useState('');

  useEffect(() => {
    const format = () => {
      const now = new Date();
      const text = now.toLocaleTimeString(locale === 'zh' ? 'zh-CN' : 'en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      setTime(text);
    };
    format();
    const timer = window.setInterval(format, 20_000);
    return () => window.clearInterval(timer);
  }, [locale]);

  return (
    <Box className="cm-statusbar" aria-hidden>
      <Box component="span" className="cm-statusbar-time">
        {time || '9:41'}
      </Box>
      <Box className="cm-statusbar-icons">
        <svg width="17" height="11" viewBox="0 0 17 11" fill="none">
          <rect x="0" y="7" width="3" height="4" rx="1" fill="currentColor" />
          <rect x="4.5" y="5" width="3" height="6" rx="1" fill="currentColor" />
          <rect x="9" y="2.5" width="3" height="8.5" rx="1" fill="currentColor" />
          <rect x="13.5" y="0" width="3" height="11" rx="1" fill="currentColor" opacity="0.35" />
        </svg>
        <svg width="16" height="11" viewBox="0 0 16 11" fill="none">
          <path
            d="M8 10.2 5.6 7.6a3.4 3.4 0 0 1 4.8 0L8 10.2Zm-4.2-4.6a6.6 6.6 0 0 1 8.4 0l1.5-1.6a8.7 8.7 0 0 0-11.4 0l1.5 1.6Z"
            fill="currentColor"
          />
        </svg>
        <svg width="25" height="12" viewBox="0 0 25 12" fill="none">
          <rect x="0.5" y="0.5" width="21" height="11" rx="3" stroke="currentColor" opacity="0.4" />
          <rect x="2" y="2" width="15" height="8" rx="1.8" fill="currentColor" />
          <path d="M23 4v4a2.2 2.2 0 0 0 0-4Z" fill="currentColor" opacity="0.4" />
        </svg>
      </Box>
    </Box>
  );
}
