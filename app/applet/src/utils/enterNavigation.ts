import React from 'react';

export const handleEnterKeyNavigation = (e: React.KeyboardEvent<HTMLElement>) => {
  if (e.key !== 'Enter') return;
  const target = e.target as HTMLElement;
  if (!target) return;

  // Allow native enter behavior inside textareas
  if (target.tagName === 'TEXTAREA') return;

  // Allow submit buttons, standard buttons, checkboxes, radios to handle enter natively
  if (
    target.tagName === 'BUTTON' ||
    target.getAttribute('type') === 'submit' ||
    target.getAttribute('type') === 'button' ||
    target.getAttribute('type') === 'checkbox' ||
    target.getAttribute('type') === 'radio'
  ) {
    return;
  }

  e.preventDefault();

  // Find parent form or modal or container
  const container =
    target.closest('form') ||
    target.closest('[role="dialog"]') ||
    target.closest('.mint-section') ||
    document.body;

  if (!container) return;

  const focusableQuery =
    'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])';
  const focusableElements = Array.from(
    container.querySelectorAll<HTMLElement>(focusableQuery)
  ).filter((el) => el.offsetParent !== null && !el.hasAttribute('disabled'));

  const currentIndex = focusableElements.indexOf(target);
  if (currentIndex !== -1 && currentIndex + 1 < focusableElements.length) {
    const nextEl = focusableElements[currentIndex + 1];
    nextEl.focus();
    if (nextEl instanceof HTMLInputElement && nextEl.type !== 'date' && nextEl.type !== 'checkbox') {
      try {
        nextEl.select();
      } catch {
        // ignore selection errors on unsupported input types
      }
    }
  }
};
