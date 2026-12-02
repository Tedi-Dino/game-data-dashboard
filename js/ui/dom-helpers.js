/**
 * Shared Ant Design 5 Segmented / button-group helpers.
 * Keeps `.is-active` and `aria-pressed` synchronized across controls.
 */

export const syncPressedButtons = (selector, isActiveFn) => {
    document.querySelectorAll(selector).forEach((btn) => {
        const active = Boolean(isActiveFn(btn));
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
    });
};

export const wireSegmentedControl = (selector, getValue, onSelect) => {
    const buttons = document.querySelectorAll(selector);
    buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
            const value = getValue(btn);
            syncPressedButtons(selector, (el) => el === btn);
            onSelect(value, btn);
        });
    });
};
