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

  prompt.value = prompt.value.trim();

  const shortPrompt =
    "Suggest 15 specific, genuinely desirable gifts for a family gift exchange. Mixed ages, random recipient, one wrapped gift per person. Hard rules: $75–$100 paid before tax, receipt required (aim for $85); one gift or one bundle; no cash, gift cards, or vouchers; no board games or tabletop games; no screens or screen-based entertainment; alcohol is allowed (sealed, with a no-questions trade-out). For each: a specific product, why it fits, approximate price, where to find it, and a raid rating out of 5 for how likely someone is to challenge for it. Avoid clichés, filler bundles, and gifts that need extra purchases. Finish with the three most fought-over ideas and the safest crowd-pleaser.";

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
      showStatus(`${label} copied. Paste it into the gift tool.`);
    } catch (error) {
      const copied = fallbackCopy(text);
      showStatus(
        copied
          ? `${label} copied. Paste it into the gift tool.`
          : `Select the ${label.toLowerCase()} and copy it manually.`
      );
    }
  };

  copyFull.addEventListener("click", () => {
    copyText(prompt.value, "Full prompt");
  });

  if (copyShort) {
    copyShort.addEventListener("click", () => {
      copyText(shortPrompt, "Short prompt");
    });
  }
})();
