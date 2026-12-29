import type { AnchorHTMLAttributes, MouseEvent } from 'react';
import { router } from '../app/router.ts';

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  /** A path of this app, for example cardPath(key). */
  to: string;
}

/** Opens a screen above the current one. A new tab still works on the desktop. */
export const Link = ({ to, onClick, ...rest }: LinkProps) => {
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    const wantsTab = event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0;
    if (event.defaultPrevented || wantsTab) return;
    event.preventDefault();
    router.push(to);
  };
  return <a {...rest} href={to} draggable={false} onClick={open} />;
};
