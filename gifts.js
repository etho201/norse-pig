(() => {
  "use strict";

  const year = document.getElementById("year");
  if (year) {
    year.textContent = String(new Date().getFullYear());
  }

  const prompt = document.getElementById("gift-prompt");
  const copyFull = document.getElementById("copy-prompt");
  const copyShort = document.getElementById("copy-short");
  const status = document.getElementById("copy-status");

  if (!prompt || !copyFull) {
    return;
  }

  const playersInput = document.getElementById("prompt-players");
  const dietaryInput = document.getElementById("prompt-dietary");
  const shortEl = document.getElementById("short-prompt-text");

  const promptTemplate = prompt.value.trim();
  const shortTemplate = shortEl ? shortEl.textContent.trim() : "";

  const players = () => {
    const value = playersInput ? Number.parseInt(playersInput.value, 10) : 10;
    return Number.isFinite(value) && value > 0 ? String(value) : "10";
  };

  const dietary = () => {
    const value = dietaryInput ? dietaryInput.value.trim() : "";
    return value || "none";
  };

  const build = (template) =>
    template
      .replace(/\[Edit: number of players\]/g, players())
      .replace(/\[Edit: dietary restrictions \/ allergies\]/g, dietary());

  const updatePrompt = () => {
    prompt.value = build(promptTemplate);
    if (shortEl) {
      shortEl.textContent = build(shortTemplate);
    }
  };

  if (playersInput) {
    playersInput.addEventListener("input", updatePrompt);
  }
  if (dietaryInput) {
    dietaryInput.addEventListener("input", updatePrompt);
  }

  updatePrompt();

  let statusTimer = 0;

  const showStatus = (message) => {
    if (!status) {
      return;
    }
    status.textContent = message;
    window.clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => {
      status.textContent = "";
    }, 4000);
  };

  const fallbackCopy = (text) => {
    const helper = document.createElement("textarea");
    helper.value = text;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.left = "-9999px";
    document.body.append(helper);
    helper.select();

    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (error) {
      copied = false;
    }

    helper.remove();
    if (!copied) {
      prompt.focus();
      prompt.select();
    }
    return copied;
  };

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      showStatus(`${label} copied. Paste it into your AI chat.`);
    } catch (error) {
      const copied = fallbackCopy(text);
      showStatus(
        copied
          ? `${label} copied. Paste it into your AI chat.`
          : `Select the ${label.toLowerCase()} and copy it manually.`
      );
    }
  };

  copyFull.addEventListener("click", () => {
    copyText(prompt.value, "Full prompt");
  });

  if (copyShort) {
    copyShort.addEventListener("click", () => {
      if (shortTemplate) {
        copyText(build(shortTemplate), "Short prompt");
      }
    });
  }
})();
