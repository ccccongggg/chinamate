import { redirect } from 'next/navigation';
import { defaultLocale } from '@/i18n/routing';

/** 无语言前缀的入口统一重定向到默认语言。 */
export default function RootPage() {
  redirect(`/${defaultLocale}`);
}
