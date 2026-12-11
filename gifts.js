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
    "Suggest 15 specific, genuinely desirable gifts for a family gift exchange of adults (young adults through their 50s). The recipient is random, so every gift must appeal broadly. Hard rules: $40–$60 paid before tax, receipt required (aim for $45–$55, roughly $50; don't spend to the ceiling); one gift or one bundle; no cash, gift cards, or vouchers; no board games or tabletop games; no screens or screen-based entertainment; alcohol is allowed (sealed, legal); no clothing, shoes, or anything sized; no highly personal items; experiences must be within 20–30 miles of Raleigh, NC (no travel-required gifts, including national park passes). Favor broad appeal: proven gift-guide picks are welcome when the quality is real. Keep the list varied across categories and avoid multiple variations of the same product; a few fresh finds are fine, but most should be things most of the table would want. For each: a specific product, why it fits this adult table, approximate price before tax, where to find it (include Amazon or Target when available), and a raid rating out of 5 for how likely someone is to challenge for it. Avoid filler bundles and gifts that need extra purchases. If you cannot verify a link or price, say 'estimated' and give a retailer plus an exact search phrase; never invent a URL or price. Finish with the three most fought-over ideas and the safest crowd-pleaser.";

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
      copyText(shortPrompt, "Short prompt");
    });
  }
})();
