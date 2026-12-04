export function demoHref(config) {
  const phone = config.verifiedPhone;
  if (config.DEMO_CTA_ENABLED !== true || typeof phone !== 'string' || !/^\+?[1-9]\d{7,14}$/.test(phone.trim())) {
    return null;
  }
  return `https://wa.me/${phone.trim().replace(/^\+/, '')}`;
}
