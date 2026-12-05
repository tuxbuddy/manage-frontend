const FALLBACK_FILENAME = 'instances.zip';

const parseParameters = (header: string) => {
  const parameters = new Map<string, string>();
  const pattern = /(?:^|;)\s*([^=;\s]+)\s*=\s*(?:"((?:\\.|[^"])*)"|([^;]*))/g;

  Array.from(header.matchAll(pattern)).forEach((match) => {
    const value = match[2] === undefined ? match[3].trim() : match[2].replace(/\\(.)/g, '$1');
    parameters.set(match[1].toLowerCase(), value);
  });

  return parameters;
};

const decodeExtendedFilename = (value: string) => {
  const match = /^([^']*)'[^']*'(.*)$/.exec(value);
  if (!match || !/^utf-8$/i.test(match[1])) return undefined;
  try {
    return decodeURIComponent(match[2]);
  } catch {
    return undefined;
  }
};

const isSafeFilename = (filename: string) => {
  const hasControlCharacter = Array.from(filename).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || code === 127;
  });

  return (
    filename !== '' &&
    filename !== '.' &&
    filename !== '..' &&
    !filename.includes('/') &&
    !filename.includes('\\') &&
    !hasControlCharacter
  );
};

const getDownloadFilename = (contentDisposition?: string | null) => {
  if (!contentDisposition) return FALLBACK_FILENAME;

  try {
    const parameters = parseParameters(contentDisposition);
    const extendedFilename = parameters.get('filename*');
    const filename =
      (extendedFilename && decodeExtendedFilename(extendedFilename)) ||
      decodeURIComponent(parameters.get('filename') || '');

    return filename && isSafeFilename(filename) ? filename : FALLBACK_FILENAME;
  } catch {
    return FALLBACK_FILENAME;
  }
};

export default getDownloadFilename;
