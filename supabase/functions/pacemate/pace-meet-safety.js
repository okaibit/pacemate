export const paceMeetReportReasons = [
  'Harassment', 'Spam or scam', 'Threats or safety', 'Inappropriate content', 'Other',
];

export function paceMeetMessageId(value) {
  const id = typeof value === 'number' && Number.isSafeInteger(value) ? String(value) : value;
  return typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) && BigInt(id) <= 9223372036854775807n ? id : null;
}
