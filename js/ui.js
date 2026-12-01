/**
 * PantryPal - UI Rendering, Modals, Cooking Mode, Charts & Toasts
 */
(function (global) {
  "use strict";

  global.PantryPal = global.PantryPal || {};

  const CATEGORY_META = {
    vegetables: { label: "Vegetables", emoji: "🥦" },
    dairy: { label: "Dairy", emoji: "🧀" },
    grains: { label: "Grains & Flours", emoji: "🌾" },
    proteins: { label: "Proteins", emoji: "🫘" },
    spices: { label: "Spices & Herbs", emoji: "🌶️" },
    pantry: { label: "Pantry Staples", emoji: "🫙" },
    fruits: { label: "Fruits", emoji: "🍋" }
  };

  const CUISINE_ART = {
    Indian: { grad: "linear-gradient(135deg, #FF9A3C 0%, #E0532C 100%)", emoji: "🍛" },
    Italian: { grad: "linear-gradient(135deg, #2D6A4F 0%, #52B788 100%)", emoji: "🍝" },
    "Indo-Chinese": { grad: "linear-gradient(135deg, #D9480F 0%, #F59F00 100%)", emoji: "🥢" },
    Chinese: { grad: "linear-gradient(135deg, #B5179E 0%, #F72585 100%)", emoji: "🥡" },
    Continental: { grad: "linear-gradient(135deg, #3A5A40 0%, #A3B18A 100%)", emoji: "🍳" },
    "Quick Snack": { grad: "linear-gradient(135deg, #E76F51 0%, #F4A261 100%)", emoji: "🥨" },
    "Middle Eastern": { grad: "linear-gradient(135deg, #8D5524 0%, #C68642 100%)", emoji: "🥙" }
  };

  const CATEGORY_EMOJI = {
    breakfast: "🥞",
    lunch: "🍱",
    dinner: "🍽️",
    snack: "🍿",
    dessert: "🍮"
  };

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getCoverArt(recipe) {
    const base = CUISINE_ART[recipe.cuisine] || {
      grad: "linear-gradient(135deg, #1B4332 0%, #40916C 100%)",
      emoji: "🍲"
    };
    const catEmoji = CATEGORY_EMOJI[recipe.category] || base.emoji;
    const dishEmoji = recipe.emoji || (recipe.category === "dessert" ? "🍮" : base.emoji);
    return { grad: base.grad, emoji: dishEmoji, subEmoji: catEmoji };
  }

  function getDietBadge(diet) {
    if (diet === "non-veg") return { cls: "diet-nonveg", label: "Non-Veg" };
    if (diet === "vegan") return { cls: "diet-vegan", label: "Vegan" };
    if (diet === "jain-friendly") return { cls: "diet-jain", label: "Jain" };
    return { cls: "diet-veg", label: "Veg" };
  }

  function showToast(message, type) {
    const container = document.getElementById("toast-container");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = "toast toast-" + (type || "info");
    toast.setAttribute("role", "status");
    toast.textContent = message;
    container.appendChild(toast);

    requestAnimationFrame(function () {
      toast.classList.add("show");
    });

    setTimeout(function () {
      toast.classList.remove("show");
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 280);
    }, 2800);
  }

  function renderProgressRing(percent) {
    const r = 18;
    const c = 2 * Math.PI * r;
    const offset = c - (percent / 100) * c;
    const colorClass = percent >= 75 ? "ring-high" : percent >= 45 ? "ring-mid" : "ring-low";
    return (
      '<div class="match-ring ' + colorClass + '" aria-label="' + percent + '% ingredient match">' +
        '<svg viewBox="0 0 44 44" width="44" height="44">' +
          '<circle class="ring-bg" cx="22" cy="22" r="' + r + '"></circle>' +
          '<circle class="ring-fg" cx="22" cy="22" r="' + r + '" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"></circle>' +
        "</svg>" +
        '<span class="ring-text">' + percent + "%</span>" +
      "</div>"
    );
  }

  function renderRecipeCard(entry, index, isFav, ingMap) {
    ingMap = ingMap || {};
    const r = entry.recipe;
    const m = entry.match;
    const art = getCoverArt(r);
    const diet = getDietBadge(r.diet);

    let missingHTML = "";
    if (m.neededCount === 0 || m.missingItems.length === 0) {
      missingHTML = '<p class="card-match-ready">✨ Ready to cook with what you have!</p>';
    } else {
      const names = m.missingItems.slice(0, 3).map(function (item) {
        return escapeHTML(item.name);
      });
      const extra = m.missingItems.length > 3 ? " +" + (m.missingItems.length - 3) + " more" : "";
      missingHTML = '<p class="card-missing"><strong>Missing:</strong> ' + names.join(", ") + extra + "</p>";

      const subHint = m.missingItems.find(function (item) {
        return item.substitutesAvailable.length > 0;
      });
      if (subHint) {
        const sub = subHint.substitutesAvailable[0];
        missingHTML +=
          '<p class="card-sub-hint">💡 Use ' + sub.emoji + " " + escapeHTML(sub.name) +
          " for " + escapeHTML(subHint.name) + "</p>";
      }
    }

    const haveSet = new Set(m.haveIds);
    const requiredRefs = (r.ingredients || []).filter(function (ri) { return !ri.optional && !(ingMap[ri.ref] && ingMap[ri.ref].staple) && ri.ref !== "salt" && ri.ref !== "water"; });
    const shown = requiredRefs.slice(0, 8);
    const chipsHTML = shown.map(function (ri) {
      const meta = ingMap[ri.ref] || { name: ri.ref, emoji: "🥘" };
      const have = haveSet.has(ri.ref);
      return '<li class="mini-chip ' + (have ? "chip-have" : "chip-need") + '">' + (have ? "✓ " : "") + escapeHTML(meta.name.split(" (")[0]) + "</li>";
    }).join("") + (requiredRefs.length > shown.length ? '<li class="mini-chip chip-more">+' + (requiredRefs.length - shown.length) + " more</li>" : "");
    const ingredientsHTML = '<div class="card-ingredients"><span class="card-ing-label">You need</span><ul class="mini-chip-list">' + chipsHTML + "</ul></div>";

    return (
      '<article class="recipe-card" data-recipe-id="' + escapeHTML(r.id) + '" style="--stagger:' + Math.min(index, 12) + ';" tabindex="0">' +
        '<div class="card-cover" style="background:' + art.grad + ';">' +
          '<span class="card-cover-emoji" aria-hidden="true">' + art.emoji + "</span>" +
          '<div class="card-top-badges">' +
            '<span class="diet-pill ' + diet.cls + '"><span class="diet-dot"></span>' + diet.label + "</span>" +
            '<button class="fav-btn ' + (isFav ? "active" : "") + '" data-action="toggle-fav" data-recipe-id="' + escapeHTML(r.id) + '" aria-label="' + (isFav ? "Remove from favorites" : "Add to favorites") + '">' +
              (isFav ? "♥" : "♡") +
            "</button>" +
          "</div>" +
          '<div class="card-bottom-badges">' +
            '<span class="meta-pill">⏱ ' + r.totalTime + "m</span>" +
            '<span class="meta-pill">' + escapeHTML(r.difficulty) + "</span>" +
            '<span class="meta-pill">' + r.calories + " kcal</span>" +
          "</div>" +
        "</div>" +
        '<div class="card-body">' +
          '<div class="card-header-row">' +
            '<div>' +
              '<span class="card-cuisine">' + escapeHTML(r.cuisine) + " · " + escapeHTML(r.category) + "</span>" +
              '<h3 class="card-title">' + escapeHTML(r.name) + "</h3>" +
            "</div>" +
            renderProgressRing(m.matchPercent) +
          "</div>" +
          '<p class="card-have-count">You have <strong>' + m.haveCount + "/" + m.neededCount + "</strong> ingredients</p>" +
          missingHTML +
          ingredientsHTML +
          '<span class="card-cta">View ingredients &amp; method →</span>' +
        "</div>" +
      "</article>"
    );
  }

  function drawNutritionDonut(canvas, nutrition) {
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext("2d");
    const size = 140;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = size + "px";
    canvas.style.height = size + "px";
    ctx.scale(dpr, dpr);

    const pCal = (nutrition.protein || 0) * 4;
    const cCal = (nutrition.carbs || 0) * 4;
    const fCal = (nutrition.fat || 0) * 9;
    const total = pCal + cCal + fCal || 1;

    const slices = [
      { value: pCal, color: "#2D6A4F" },
      { value: cCal, color: "#E07A22" },
      { value: fCal, color: "#F4A261" }
    ];

    const cx = size / 2;
    const cy = size / 2;
    const radius = 54;
    let startAngle = -Math.PI / 2;

    ctx.clearRect(0, 0, size, size);
    slices.forEach(function (slice) {
      const angle = (slice.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, startAngle + angle);
      ctx.strokeStyle = slice.color;
      ctx.lineWidth = 18;
      ctx.lineCap = "butt";
      ctx.stroke();
      startAngle += angle;
    });
  }

  function playTimerBeep() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      [0, 0.25, 0.5].forEach(function (delay, idx) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = idx === 2 ? 880 : 660;
        gain.gain.setValueAtTime(0.18, ctx.currentTime + delay);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + delay);
        osc.stop(ctx.currentTime + delay + 0.22);
      });
    } catch (e) {
      // AudioContext blocked or unavailable
    }
  }

  function generateShoppingXML(items) {
    const doc = document.implementation.createDocument(null, "shoppingList", null);
    const root = doc.documentElement;
    root.setAttribute("generatedAt", new Date().toISOString());

    const byCategory = {};
    items.forEach(function (item) {
      const cat = item.category || "pantry";
      if (!byCategory[cat]) byCategory[cat] = [];
      byCategory[cat].push(item);
    });

    Object.keys(byCategory).forEach(function (cat) {
      const catEl = doc.createElement("category");
      catEl.setAttribute("name", cat);
      byCategory[cat].forEach(function (item) {
        const itemEl = doc.createElement("item");
        itemEl.setAttribute("ref", item.ref);
        itemEl.setAttribute("name", item.name);
        itemEl.setAttribute("amount", String(item.amount));
        itemEl.setAttribute("unit", item.unit);
        itemEl.setAttribute("bought", String(Boolean(item.bought)));
        catEl.appendChild(itemEl);
      });
      root.appendChild(catEl);
    });

    const serializer = new XMLSerializer();
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + serializer.serializeToString(doc);
  }

  global.PantryPal.UI = {
    CATEGORY_META: CATEGORY_META,
    escapeHTML: escapeHTML,
    getCoverArt: getCoverArt,
    getDietBadge: getDietBadge,
    showToast: showToast,
    renderProgressRing: renderProgressRing,
    renderRecipeCard: renderRecipeCard,
    drawNutritionDonut: drawNutritionDonut,
    playTimerBeep: playTimerBeep,
    generateShoppingXML: generateShoppingXML
  };
})(window);
