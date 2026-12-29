/** Joins class names and leaves out everything that is not set. */
export const cx = (...names: (string | false | null | undefined)[]): string => names.filter(Boolean).join(' ');
