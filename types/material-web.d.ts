import type { DetailedHTMLProps, HTMLAttributes } from 'react';

type MdEventHandler = (event: Event) => void;

/**
 * Attributes shared by the Material Web elements used in this app.
 * Handlers are lowercase because React 19 attaches them as native listeners
 * on custom elements.
 */
type MdElementProps = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
  label?: string;
  name?: string;
  value?: string | number;
  type?: string;
  href?: string;
  target?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  error?: boolean;
  selected?: boolean;
  checked?: boolean;
  open?: boolean;
  active?: boolean;
  indeterminate?: boolean;
  rows?: number;
  max?: number | string;
  min?: number | string;
  maxlength?: number;
  autocomplete?: string;
  anchor?: string;
  quick?: boolean;
  elevated?: boolean;
  removable?: boolean;
  'supporting-text'?: string;
  'error-text'?: string;
  'active-tab-index'?: number;
  'inline-icon'?: boolean;
  'has-icon'?: boolean;
  'trailing-icon'?: boolean;
  'no-asterisk'?: boolean;
  'prefix-text'?: string;
  'suffix-text'?: string;
  'positioning'?: string;
  'anchor-corner'?: string;
  onclick?: MdEventHandler;
  onchange?: MdEventHandler;
  oninput?: MdEventHandler;
  onclose?: MdEventHandler;
  onclosed?: MdEventHandler;
  onopen?: MdEventHandler;
  onopened?: MdEventHandler;
  oncancel?: MdEventHandler;
  onkeydown?: (event: KeyboardEvent) => void;
};

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'md-icon': MdElementProps;
      'md-icon-button': MdElementProps;
      'md-filled-icon-button': MdElementProps;
      'md-filled-tonal-icon-button': MdElementProps;
      'md-filled-button': MdElementProps;
      'md-filled-tonal-button': MdElementProps;
      'md-outlined-button': MdElementProps;
      'md-text-button': MdElementProps;
      'md-outlined-text-field': MdElementProps;
      'md-outlined-select': MdElementProps;
      'md-select-option': MdElementProps;
      'md-tabs': MdElementProps;
      'md-primary-tab': MdElementProps;
      'md-secondary-tab': MdElementProps;
      'md-dialog': MdElementProps;
      'md-divider': MdElementProps;
      'md-list': MdElementProps;
      'md-list-item': MdElementProps;
      'md-linear-progress': MdElementProps & { buffer?: number; indeterminate?: boolean };
      'md-circular-progress': MdElementProps & { indeterminate?: boolean };
      'md-chip-set': MdElementProps;
      'md-filter-chip': MdElementProps;
      'md-assist-chip': MdElementProps;
      'md-menu': MdElementProps;
      'md-menu-item': MdElementProps;
      'md-ripple': MdElementProps;
      'md-focus-ring': MdElementProps;
      'md-checkbox': MdElementProps;
      'md-switch': MdElementProps;
    }
  }
}
