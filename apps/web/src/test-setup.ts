import "@testing-library/jest-dom/vitest";

// jsdom doesn't implement <dialog> modal methods or clipboard
HTMLDialogElement.prototype.showModal ||= function () { this.setAttribute("open", ""); };
HTMLDialogElement.prototype.close ||= function () { this.removeAttribute("open"); };

// cmdk (combobox list) and Radix popovers need these browser APIs
globalThis.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView ||= function () {};

// react-hot-toast reads prefers-reduced-motion
window.matchMedia ||= ((query: string) => ({
  matches: false, media: query, onchange: null, addListener() {}, removeListener() {},
  addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia;
