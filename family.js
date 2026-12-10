/* ==========================================================================
   Norse Pig — the family name bucket
   One shared list so the sample table and the digital table never drift apart.
   ========================================================================== */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.NorsePigFamily = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const names = [
    "Erik", "Renee", "Germund", "Carol", "Mike", "Kristina", "Lisa", "Soren",
    "Kaj", "Dakota", "Suzette", "Brandon", "Noah", "Abbey", "Leah", "Crystal",
    "Tristan", "Mackenzie", "Colton"
  ];

  return { names };
});
