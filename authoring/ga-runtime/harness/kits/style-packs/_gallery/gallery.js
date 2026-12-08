for (const button of document.querySelectorAll('[data-copy]')) {
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      button.textContent = button.dataset.copied;
    } catch {
      const range = document.createRange();
      range.selectNodeContents(button.nextElementSibling);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
    }
  });
}
