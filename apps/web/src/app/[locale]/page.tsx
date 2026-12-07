import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { defaultLocale, isAppLocale, localePath, locales } from '@/i18n/routing';
import { colors } from '@/ui/colors';

interface LandingPageProps {
  params: { locale: string };
}

export function generateMetadata({ params }: LandingPageProps): Metadata {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  return {
    title: locale === 'zh' ? '华伴 · 来华第一步' : 'ChinaMate · Your first month in China',
    description:
      locale === 'zh'
        ? '华伴把签证、入境与校园手续整理成一份可解释的计划，每条高风险要求都附官方来源。'
        : 'ChinaMate turns visa, entry and campus admin into one explainable plan — every high-stakes requirement carries an official source.',
  };
}

/** 公开落地页：品牌主张 + 主 CTA。无数据依赖，可按 locale 静态生成。 */
export default async function LandingPage({ params }: LandingPageProps) {
  const locale = isAppLocale(params.locale) ? params.locale : defaultLocale;
  setRequestLocale(locale);
  const t = await getTranslations('landing');
  const tLang = await getTranslations('onboarding');

  const features = [
    { n: '01', title: t('feature1Title'), body: t('feature1Body') },
    { n: '02', title: t('feature2Title'), body: t('feature2Body') },
    { n: '03', title: t('feature3Title'), body: t('feature3Body') },
  ];

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4" style={{ paddingTop: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <span
            style={{
              width: 38,
              height: 38,
              borderRadius: 12,
              backgroundColor: '#FFFFFF',
              border: '1px solid rgba(255,255,255,0.9)',
              boxShadow: '0 8px 20px rgba(22,72,62,0.12)',
              display: 'grid',
              placeItems: 'center',
              flex: '0 0 auto',
            }}
          >
            <Image src="/assets/cm-logo.png" alt="" width={28} height={28} style={{ objectFit: 'contain' }} />
          </span>
          <span
            style={{
              fontFamily: '"DM Sans", sans-serif',
              fontWeight: 700,
              fontSize: '0.9375rem',
              color: colors.ink,
            }}
          >
            ChinaMate
          </span>
          <span style={{ marginLeft: 'auto', fontSize: '0.75rem', color: colors.muted, letterSpacing: '0.06em' }}>
            华伴
          </span>
        </div>

        <span
          className="inline-flex items-center gap-2 self-start"
          style={{
            border: `1px solid ${colors.border}`,
            backgroundColor: colors.surface,
            color: colors.muted,
            borderRadius: 999,
            padding: '5px 12px',
            fontSize: 12,
            letterSpacing: '0.02em',
          }}
        >
          <span
            aria-hidden
            style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: colors.amber }}
          />
          {t('badge')}
        </span>

        <h1
          style={{
            margin: 0,
            fontFamily: '"DM Serif Display", Georgia, "Times New Roman", serif',
            fontSize: '2.75rem',
            lineHeight: 1.04,
            fontWeight: 400,
            letterSpacing: '-0.02em',
            color: colors.ink,
          }}
        >
          {t('titleLine1')}
          <br />
          <span style={{ color: colors.celadon }}>{t('titleLine2')}</span>
        </h1>

        <p style={{ margin: 0, fontSize: '0.9375rem', lineHeight: 1.65, color: colors.muted }}>
          {t('subtitle')}
        </p>

        <div className="flex flex-col gap-2" style={{ marginTop: 8 }}>
          <Link
            href={localePath(locale, '/onboarding')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 52,
              borderRadius: 999,
              backgroundColor: colors.celadon,
              color: '#FFFFFF',
              fontWeight: 600,
              textDecoration: 'none',
              fontSize: '1rem',
            }}
          >
            {t('ctaPrimary')}
          </Link>
          <Link
            href={localePath(locale, '/home')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              minHeight: 52,
              borderRadius: 999,
              border: `1px solid ${colors.border}`,
              backgroundColor: colors.surface,
              color: colors.ink,
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            {t('ctaSecondary')}
          </Link>
        </div>
      </section>

      <section className="flex flex-col gap-3" aria-label={t('feature1Title')}>
        {features.map((feature) => (
          <div
            key={feature.n}
            style={{
              border: '1px solid rgba(255,255,255,0.86)',
              borderRadius: 28,
              backgroundColor: colors.surface,
              padding: 20,
              boxShadow: '0 16px 40px rgba(22, 72, 62, 0.08)',
            }}
          >
            <div className="flex items-baseline gap-2">
              <span
                style={{
                  fontFamily: '"DM Serif Display", Georgia, serif',
                  fontSize: 18,
                  color: colors.amber,
                }}
              >
                {feature.n}
              </span>
              <h2 style={{ margin: 0, fontSize: '0.9375rem', fontWeight: 600, color: colors.ink }}>
                {feature.title}
              </h2>
            </div>
            <p style={{ margin: '6px 0 0', fontSize: '0.875rem', lineHeight: 1.6, color: colors.muted }}>
              {feature.body}
            </p>
          </div>
        ))}
      </section>

      <section
        style={{
          border: '1px solid rgba(235, 211, 174, 0.9)',
          backgroundColor: colors.amberSoft,
          borderRadius: 24,
          padding: '16px 18px',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '0.875rem', fontWeight: 600, color: colors.ink }}>
          {t('honestyTitle')}
        </h2>
        <p style={{ margin: '6px 0 0', fontSize: '0.8125rem', lineHeight: 1.6, color: '#6B4A18' }}>
          {t('honestyBody')}
        </p>
      </section>

      <footer style={{ paddingBottom: 8, textAlign: 'center' }}>
        <p style={{ margin: 0, fontSize: 12, color: colors.muted }}>{t('footer')}</p>
        <p style={{ margin: '8px 0 0', fontSize: 12, color: colors.muted }}>
          {locales.map((code) => (
            <Link
              key={code}
              href={`/${code}`}
              style={{
                marginInline: 6,
                color: code === locale ? colors.celadon : colors.muted,
                fontWeight: code === locale ? 600 : 400,
                textDecoration: 'none',
                display: 'inline-block',
                minHeight: 32,
                lineHeight: '32px',
                paddingInline: 6,
              }}
            >
              {code === 'en' ? tLang('english') : tLang('chinese')}
            </Link>
          ))}
        </p>
      </footer>
    </div>
  );
}
