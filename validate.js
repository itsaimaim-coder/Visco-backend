export const MESSAGE_MIN = 10;
export const MESSAGE_MAX = 2000;

function text(value, max) {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max);
}

export function validateAspiration(body) {
  if (!body || typeof body !== 'object') {
    return { error: 'Surat tidak bisa dibaca. Coba isi ulang.' };
  }

  const message = text(body.message, MESSAGE_MAX + 1);
  if (message.length < MESSAGE_MIN) {
    return { error: `Tulis aspirasi minimal ${MESSAGE_MIN} karakter.` };
  }
  if (message.length > MESSAGE_MAX) {
    return { error: `Isi aspirasi maksimal ${MESSAGE_MAX} karakter.` };
  }

  const name = text(body.name, 61);
  if (name.length > 60) {
    return { error: 'Nama maksimal 60 karakter.' };
  }

  const className = text(body.className, 61);
  if (className.length > 60) {
    return { error: 'Kelas maksimal 60 karakter.' };
  }

  const anonymous = body.anonymous === true || body.anonymous === 'true' || body.anonymous === 'on';

  return {
    value: {
      message,
      name: anonymous ? '' : name,
      className: anonymous ? '' : className,
      anonymous,
    },
  };
}
