import { useI18n } from '../i18n'

/** Opens beside the app, so that a form being filled in is not lost. */
export function PrivacyLink() {
  const { language, t } = useI18n()
  return (
    <a
      className="self-start text-sm underline"
      href={language === 'fr' ? '/confidentialite.html' : '/confidentialite.html#en'}
      target="_blank"
      rel="noopener"
    >
      {t({ en: 'Privacy', fr: 'Confidentialité' })}
    </a>
  )
}
