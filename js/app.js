/**
 * PantryPal - Main Application Controller
 * Coordinates state, routing between views, search/autocomplete,
 * recipe detail modal, cooking mode, meal planner, shopping list, and validator.
 */
(function (global) {
  "use strict";

  const PP = (global.PantryPal = global.PantryPal || {});

  const MAX_TIME = 120;   // slider maximum = "Any"
  const MAX_CAL = 800;    // slider maximum = "Any"
  const HOWTO_KEY = "pantrypal.howtoDismissed";

  const state = {
    ingredients: [],
    ingredientMap: {},
    recipes: [],
    recipeMap: {},
    activeView: "discover",
    kitchenIds: [],
    pantryIds: [],
    usePantryInMatch: true,
    activeCategoryTab: "vegetables",
    pantryCategoryTab: "all",
    filters: {
      diet: "all",
      cuisine: "all",
      category: "all",
      difficulty: "all",
      maxTime: MAX_TIME,
      maxCalories: MAX_CAL,
      query: ""
    },
    sortBy: "best-match",
    matchMode: "all", // all | ready | almost
    modalRecipeId: null,
    modalServings: 2,
    cooking: {
      recipe: null,
      stepIndex: 0,
      timerSeconds: 0,
      timerRunning: false,
      intervalId: null
    },
    plannerTarget: null // { day, slot }
  };

  function getEffectiveIngredientSet() {
    const combined = new Set(state.kitchenIds);
    if (state.usePantryInMatch) {
      state.pantryIds.forEach(function (id) {
        combined.add(id);
      });
    }
    return combined;
  }

  // ==================== THEME ====================
  const PRESETS = {
    breakfast: ["eggs", "bread", "butter", "milk", "banana", "oats"],
    indian: ["paneer", "onion", "tomato", "garlic", "ginger", "rice", "curd"],
    pasta: ["pasta", "garlic", "olive-oil", "tomato-puree", "cheddar-cheese", "oregano"],
    stirfry: ["noodles", "cabbage", "carrot", "bell-pepper", "soy-sauce", "garlic", "spring-onion"],
    nonveg: ["chicken", "onion", "tomato", "ginger", "garlic", "curd", "red-chili-powder", "garam-masala"],
    sweet: ["milk", "sugar", "rice", "cardamom", "almonds", "raisins", "ghee", "besan"]
  };

  function updateShoppingBadge() {
    const badge = document.getElementById("nav-shop-badge");
    if (!badge) return;
    const unbought = PP.Storage.getShoppingList().filter(function (i) { return !i.bought; }).length;
    badge.textContent = unbought;
    badge.hidden = unbought === 0;
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    PP.Storage.setTheme(theme);
    const btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.textContent = theme === "dark" ? "☀️" : "🌙";
      btn.setAttribute("aria-label", theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    }
  }

  // ==================== NAVIGATION ====================
  function switchView(viewName) {
    state.activeView = viewName;
    document.querySelectorAll(".view-section").forEach(function (sec) {
      sec.classList.toggle("active", sec.id === "view-" + viewName);
    });
    document.querySelectorAll("[data-nav]").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-nav") === viewName);
    });

    if (viewName === "pantry") renderPantryView();
    if (viewName === "planner") renderMealPlanner();
    if (viewName === "shopping") renderShoppingList();
    if (viewName === "favorites") renderFavoritesView();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ==================== HERO SEARCH & PICKER ====================
  function renderKitchenChips() {
    const container = document.getElementById("selected-ingredients-chips");
    if (!container) return;

    if (state.kitchenIds.length === 0) {
      container.innerHTML = '<span class="chips-placeholder">No fridge items selected yet — type above or tap ingredients below!</span>';
    } else {
      container.innerHTML = state.kitchenIds
        .map(function (id) {
          const ing = state.ingredientMap[id];
          if (!ing) return "";
          return (
            '<button type="button" class="ing-chip" data-remove-kitchen="' + PP.UI.escapeHTML(id) + '" aria-label="Remove ' + PP.UI.escapeHTML(ing.name) + '">' +
              '<span>' + ing.emoji + " " + PP.UI.escapeHTML(ing.name) + '</span>' +
              '<span class="chip-x" aria-hidden="true">×</span>' +
            "</button>"
          );
        })
        .join("");
    }

    const pantryToggleLabel = document.getElementById("pantry-include-count");
    if (pantryToggleLabel) {
      pantryToggleLabel.textContent = state.pantryIds.length;
    }
  }

  function renderIngredientPicker() {
    const tabsEl = document.getElementById("picker-category-tabs");
    const gridEl = document.getElementById("picker-ingredient-grid");
    if (!tabsEl || !gridEl) return;

    const cats = Object.keys(PP.UI.CATEGORY_META);
    tabsEl.innerHTML = cats
      .map(function (cat) {
        const meta = PP.UI.CATEGORY_META[cat];
        const active = state.activeCategoryTab === cat ? "active" : "";
        return (
          '<button type="button" class="cat-tab ' + active + '" data-picker-cat="' + cat + '">' +
            meta.emoji + " " + meta.label +
          "</button>"
        );
      })
      .join("");

    const filtered = state.ingredients.filter(function (ing) {
      return ing.category === state.activeCategoryTab && !ing.staple;
    });

    gridEl.innerHTML = filtered
      .map(function (ing) {
        const selected = state.kitchenIds.indexOf(ing.id) >= 0;
        const inPantry = state.usePantryInMatch && state.pantryIds.indexOf(ing.id) >= 0;
        return (
          '<button type="button" class="picker-pill ' + (selected ? "selected" : "") + (inPantry && !selected ? " in-pantry" : "") + '" data-toggle-kitchen="' + PP.UI.escapeHTML(ing.id) + '">' +
            '<span class="pill-emoji">' + ing.emoji + "</span>" +
            '<span class="pill-name">' + PP.UI.escapeHTML(ing.name) + "</span>" +
            (inPantry && !selected ? '<span class="pill-pantry-tag">Pantry</span>' : "") +
          "</button>"
        );
      })
      .join("");
  }

  function toggleKitchenIngredient(id) {
    const idx = state.kitchenIds.indexOf(id);
    if (idx >= 0) {
      state.kitchenIds.splice(idx, 1);
    } else {
      state.kitchenIds.push(id);
    }
    PP.Storage.setKitchen(state.kitchenIds);
    renderKitchenChips();
    renderIngredientPicker();
    renderRecipeResults();
  }

  function setupAutocomplete() {
    const input = document.getElementById("ingredient-search-input");
    const listEl = document.getElementById("ingredient-autocomplete");
    if (!input || !listEl) return;

    let activeIdx = -1;

    function closeDropdown() {
      listEl.innerHTML = "";
      listEl.classList.remove("open");
      activeIdx = -1;
    }

    function selectMatch(id) {
      if (state.kitchenIds.indexOf(id) === -1) {
        state.kitchenIds.push(id);
        PP.Storage.setKitchen(state.kitchenIds);
        renderKitchenChips();
        renderIngredientPicker();
        renderRecipeResults();
        const ing = state.ingredientMap[id];
        if (ing) PP.UI.showToast("Added " + ing.emoji + " " + ing.name, "success");
      }
      input.value = "";
      closeDropdown();
    }

    input.addEventListener("input", function () {
      const q = input.value.trim().toLowerCase();
      if (!q) {
        closeDropdown();
        return;
      }

      const matches = state.ingredients
        .filter(function (ing) {
          return !ing.staple && ing.name.toLowerCase().indexOf(q) >= 0;
        })
        .slice(0, 8);

      if (matches.length === 0) {
        listEl.innerHTML = '<div class="ac-empty">No matching ingredient found</div>';
        listEl.classList.add("open");
        return;
      }

      activeIdx = 0;
      listEl.innerHTML = matches
        .map(function (ing, i) {
          const already = state.kitchenIds.indexOf(ing.id) >= 0;
          return (
            '<button type="button" class="ac-item ' + (i === 0 ? "highlighted" : "") + '" data-ac-id="' + PP.UI.escapeHTML(ing.id) + '">' +
              '<span>' + ing.emoji + " " + PP.UI.escapeHTML(ing.name) + "</span>" +
              '<span class="ac-cat">' + (already ? "Added ✓" : ing.category) + "</span>" +
            "</button>"
          );
        })
        .join("");
      listEl.classList.add("open");
    });

    input.addEventListener("keydown", function (e) {
      const items = listEl.querySelectorAll(".ac-item");
      if (!items.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        activeIdx = (activeIdx + 1) % items.length;
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        activeIdx = (activeIdx - 1 + items.length) % items.length;
      } else if (e.key === "Enter" && activeIdx >= 0) {
        e.preventDefault();
        const id = items[activeIdx].getAttribute("data-ac-id");
        if (id) selectMatch(id);
        return;
      } else if (e.key === "Escape") {
        closeDropdown();
        return;
      }
      items.forEach(function (el, idx) {
        el.classList.toggle("highlighted", idx === activeIdx);
      });
    });

    listEl.addEventListener("click", function (e) {
      const btn = e.target.closest(".ac-item");
      if (btn) selectMatch(btn.getAttribute("data-ac-id"));
    });

    document.addEventListener("click", function (e) {
      if (!e.target.closest(".search-box-wrap")) closeDropdown();
    });
  }

  // ==================== FILTERS & RESULTS ====================
  function populateCuisineFilter() {
    const select = document.getElementById("filter-cuisine");
    if (!select) return;
    const cuisines = Array.from(
      new Set(state.recipes.map(function (r) { return r.cuisine; }))
    ).sort();
    select.innerHTML =
      '<option value="all">All Cuisines</option>' +
      cuisines.map(function (c) {
        return '<option value="' + PP.UI.escapeHTML(c) + '">' + PP.UI.escapeHTML(c) + "</option>";
      }).join("");
  }

  function renderActiveFilterChips() {
    const container = document.getElementById("active-filter-chips");
    if (!container) return;
    const chips = [];

    if (state.filters.diet !== "all") {
      chips.push({ key: "diet", label: "Diet: " + state.filters.diet });
    }
    if (state.filters.cuisine !== "all") {
      chips.push({ key: "cuisine", label: "Cuisine: " + state.filters.cuisine });
    }
    if (state.filters.category !== "all") {
      chips.push({ key: "category", label: "Meal: " + state.filters.category });
    }
    if (state.filters.difficulty !== "all") {
      chips.push({ key: "difficulty", label: "Level: " + state.filters.difficulty });
    }
    if (state.filters.maxTime < MAX_TIME) {
      chips.push({ key: "maxTime", label: "Under " + state.filters.maxTime + " min" });
    }
    if (state.filters.maxCalories < MAX_CAL) {
      chips.push({ key: "maxCalories", label: "≤ " + state.filters.maxCalories + " kcal" });
    }
    if (state.filters.query && state.filters.query.trim()) {
      chips.push({ key: "query", label: "Search: \"" + state.filters.query.trim() + "\"" });
    }

    if (chips.length === 0) {
      container.innerHTML = "";
      return;
    }

    container.innerHTML =
      chips
        .map(function (c) {
          return (
            '<button type="button" class="filter-chip" data-clear-filter="' + c.key + '">' +
              PP.UI.escapeHTML(c.label) + " ×" +
            "</button>"
          );
        })
        .join("") +
      '<button type="button" class="filter-chip clear-all" data-clear-filter="all">Clear all</button>';
  }

  function renderMatchTabs(total, ready, almost, haveCount) {
    const el = document.getElementById("match-tabs");
    if (!el) return;
    const tabs = [
      { mode: "all", label: "All recipes", count: total },
      { mode: "ready", label: "✅ Can cook now", count: ready },
      { mode: "almost", label: "🛒 Missing 1–2 items", count: almost }
    ];
    el.innerHTML = tabs.map(function (t) {
      return '<button type="button" role="tab" aria-selected="' + (state.matchMode === t.mode) + '" class="match-tab' + (state.matchMode === t.mode ? " active" : "") +
        '" data-match-mode="' + t.mode + '">' + t.label + ' <span class="match-tab-count">' + t.count + "</span></button>";
    }).join("");
  }

  function renderRecipeResults() {
    const grid = document.getElementById("recipe-results-grid");
    const countEl = document.getElementById("results-count");
    if (!grid) return;

    const userSet = getEffectiveIngredientSet();
    const allRanked = PP.Matcher.rankAndFilter(
      state.recipes,
      userSet,
      state.ingredientMap,
      state.filters,
      state.sortBy
    );

    const readyCount = allRanked.filter(function (e) { return e.match.missingItems.length === 0; }).length;
    const almostCount = allRanked.filter(function (e) { return e.match.missingItems.length >= 1 && e.match.missingItems.length <= 2; }).length;
    renderMatchTabs(allRanked.length, readyCount, almostCount, userSet.size);

    let ranked = allRanked;
    if (state.matchMode === "ready") {
      ranked = allRanked.filter(function (e) { return e.match.missingItems.length === 0; });
    } else if (state.matchMode === "almost") {
      ranked = allRanked.filter(function (e) { return e.match.missingItems.length >= 1 && e.match.missingItems.length <= 2; });
    }

    if (countEl) {
      countEl.textContent = ranked.length + (ranked.length === 1 ? " recipe" : " recipes");
    }

    const hintEl = document.getElementById("results-hint");
    if (hintEl) {
      hintEl.hidden = state.kitchenIds.length > 0;
      hintEl.textContent = "👆 Showing all " + state.recipes.length + " recipes. Add what you have in your fridge above and they will be sorted by what you can cook.";
    }

    renderActiveFilterChips();

    if (ranked.length === 0) {
      grid.innerHTML =
        '<div class="empty-state">' +
          '<div class="empty-emoji">🍽️</div>' +
          (state.matchMode !== "all"
            ? "<h3>Nothing here yet</h3><p>Add a few more ingredients to your fridge, or switch to <strong>All recipes</strong> to see everything.</p>" +
              '<button type="button" class="btn btn-primary" data-match-mode="all">Show all recipes</button>'
            : "<h3>No recipes match your current filters</h3>" +
              "<p>Try increasing the max cooking time or clearing a few filters.</p>" +
              '<button type="button" class="btn btn-primary" id="empty-reset-filters">Reset Filters</button>') +
        "</div>";
      return;
    }

    const favSet = new Set(PP.Storage.getFavorites());
    grid.innerHTML = ranked
      .map(function (entry, idx) {
        return PP.UI.renderRecipeCard(entry, idx, favSet.has(entry.recipe.id), state.ingredientMap);
      })
      .join("");
  }

  // ==================== SURPRISE ME ====================
  function handleSurpriseMe(btn) {
    btn.classList.add("spinning");
    setTimeout(function () {
      btn.classList.remove("spinning");
      const userSet = getEffectiveIngredientSet();
      const ranked = PP.Matcher.rankAndFilter(
        state.recipes,
        userSet,
        state.ingredientMap,
        state.filters,
        "best-match"
      );
      if (!ranked.length) {
        PP.UI.showToast("No recipes match your current filters!", "warn");
        return;
      }
      const highMatch = ranked.filter(function (e) {
        return e.match.matchPercent >= 70;
      });
      const pool = highMatch.length > 0 ? highMatch : ranked.slice(0, 5);
      const chosen = pool[Math.floor(Math.random() * pool.length)];

      if (highMatch.length > 0) {
        PP.UI.showToast("🎲 Surprise! " + chosen.recipe.name + " (" + chosen.match.matchPercent + "% match)", "success");
      } else {
        PP.UI.showToast("🎲 Closest match: " + chosen.recipe.name + " (" + chosen.match.matchPercent + "% match)", "info");
      }
      openRecipeModal(chosen.recipe.id);
    }, 550);
  }

  // ==================== RECIPE DETAIL MODAL ====================
  function openRecipeModal(recipeId) {
    const recipe = state.recipeMap[recipeId];
    if (!recipe) return;

    state.modalRecipeId = recipeId;
    state.modalServings = recipe.baseServings;
    PP.Storage.addRecentlyViewed(recipeId);
    renderRecipeModal();

    const modal = document.getElementById("recipe-modal");
    if (modal) {
      modal.classList.add("open");
      modal.setAttribute("aria-hidden", "false");
      document.body.style.overflow = "hidden";
    }
  }

  function closeRecipeModal() {
    const modal = document.getElementById("recipe-modal");
    if (modal) {
      modal.classList.remove("open");
      modal.setAttribute("aria-hidden", "true");
      document.body.style.overflow = "";
    }
    state.modalRecipeId = null;
  }

  function renderRecipeModal() {
    const recipe = state.recipeMap[state.modalRecipeId];
    const body = document.getElementById("recipe-modal-body");
    if (!recipe || !body) return;

    const userSet = getEffectiveIngredientSet();
    const match = PP.Matcher.evaluateRecipe(recipe, userSet, state.ingredientMap);
    const scaleFactor = state.modalServings / (recipe.baseServings || 1);
    const art = PP.UI.getCoverArt(recipe);
    const diet = PP.UI.getDietBadge(recipe.diet);
    const isFav = PP.Storage.isFavorite(recipe.id);

    const ingListHTML = recipe.ingredients
      .map(function (ri) {
        const meta = state.ingredientMap[ri.ref] || { name: ri.ref, emoji: "🥘", substitutes: [] };
        const isStaple = PP.Matcher.isStaple(ri.ref, state.ingredientMap);
        const have = isStaple || userSet.has(ri.ref);
        const q = PP.Matcher.formatQuantity(ri.amount, ri.unit, scaleFactor);

        let statusClass = have ? "ing-have" : ri.optional ? "ing-optional" : "ing-missing";
        let statusTag = have ? "✓ Have" : ri.optional ? "Optional" : "Missing";
        let subNote = "";

        if (!have && !ri.optional && meta.substitutes && meta.substitutes.length) {
          const availSub = meta.substitutes.find(function (s) { return userSet.has(s); });
          if (availSub && state.ingredientMap[availSub]) {
            const sm = state.ingredientMap[availSub];
            subNote = '<span class="ing-sub-note">Substitute with ' + sm.emoji + " " + PP.UI.escapeHTML(sm.name) + "</span>";
          }
        }

        const prepNote = ri.note ? '<span class="detail-ing-note">' + PP.UI.escapeHTML(ri.note) + "</span>" : "";

        return (
          '<li class="detail-ing-item ' + statusClass + '">' +
            '<label class="detail-ing-check">' +
              '<input type="checkbox" ' + (have ? "checked" : "") + ' />' +
              '<span class="detail-ing-name">' + meta.emoji + " " + PP.UI.escapeHTML(meta.name) + prepNote + "</span>" +
              subNote +
            "</label>" +
            '<div class="detail-ing-right">' +
              '<span class="detail-ing-qty">' + PP.UI.escapeHTML(q.amountText + (q.unitText ? " " + q.unitText : "")) + "</span>" +
              '<span class="detail-ing-status">' + statusTag + "</span>" +
            "</div>" +
          "</li>"
        );
      })
      .join("");

    const stepsHTML = recipe.steps
      .map(function (st) {
        return (
          '<li class="detail-step">' +
            '<span class="step-num">' + st.order + "</span>" +
            '<div class="step-text">' +
              "<p>" + PP.UI.escapeHTML(st.text) + "</p>" +
              (st.timer ? '<span class="step-timer-badge">⏱ ' + st.timer + " min timer</span>" : "") +
            "</div>" +
          "</li>"
        );
      })
      .join("");

    body.innerHTML =
      '<div class="modal-hero" style="background:' + art.grad + ';">' +
        '<button type="button" class="modal-close-btn" id="close-recipe-modal" aria-label="Close recipe">✕</button>' +
        '<div class="modal-hero-emoji" aria-hidden="true">' + art.emoji + "</div>" +
        '<div class="modal-hero-meta">' +
          '<span class="diet-pill ' + diet.cls + '"><span class="diet-dot"></span>' + diet.label + "</span>" +
          '<span class="meta-pill">' + PP.UI.escapeHTML(recipe.cuisine) + "</span>" +
          '<span class="meta-pill">Prep ' + recipe.prepTime + "m · Cook " + recipe.cookTime + "m</span>" +
          '<span class="meta-pill">' + PP.UI.escapeHTML(recipe.difficulty) + "</span>" +
        "</div>" +
        '<h2 id="modal-recipe-title">' + PP.UI.escapeHTML(recipe.name) + "</h2>" +
        '<p class="modal-desc">' + PP.UI.escapeHTML(recipe.description) + "</p>" +
        (recipe.tags.length
          ? '<div class="modal-tags">' + recipe.tags.slice(0, 5).map(function (t) { return '<span class="modal-tag">#' + PP.UI.escapeHTML(t) + "</span>"; }).join("") + "</div>"
          : "") +
      "</div>" +
      '<div class="modal-actions-bar">' +
        '<button type="button" class="btn btn-primary" id="start-cooking-btn">👨‍🍳 Start Cooking Mode</button>' +
        '<button type="button" class="btn btn-secondary" id="add-missing-shopping-btn" ' + (match.missingItems.length === 0 ? "disabled" : "") + '>' +
          "🛒 Add Missing (" + match.missingItems.length + ")" +
        "</button>" +
        '<button type="button" class="btn btn-outline" id="modal-fav-btn">' +
          (isFav ? "♥ Saved" : "♡ Save") +
        "</button>" +
      "</div>" +
      '<div class="modal-grid">' +
        '<section class="modal-section">' +
          '<div class="servings-header">' +
            "<h3>Ingredients</h3>" +
            '<div class="servings-scaler" aria-label="Adjust servings">' +
              '<button type="button" class="scaler-btn" id="servings-minus" aria-label="Decrease servings">−</button>' +
              '<span id="servings-value">' + state.modalServings + " servings</span>" +
              '<button type="button" class="scaler-btn" id="servings-plus" aria-label="Increase servings">+</button>' +
            "</div>" +
          "</div>" +
          '<p class="ing-summary">You need <strong>' + match.neededCount + "</strong> main ingredients · " +
            '<span class="sum-have">' + match.haveCount + " in your kitchen</span> · " +
            '<span class="sum-need">' + match.missingItems.length + " to buy</span></p>" +
          '<ul class="detail-ing-list">' + ingListHTML + "</ul>" +
          '<button type="button" class="btn btn-outline btn-copy-ing" id="copy-ingredients-btn">📋 Copy ingredient list</button>' +
        "</section>" +
        '<aside class="modal-sidebar">' +
          '<div class="nutrition-card">' +
            "<h3>Nutrition <small>(per serving)</small></h3>" +
            '<div class="nutrition-body">' +
              '<div class="donut-wrap">' +
                '<canvas id="nutrition-donut-canvas" width="140" height="140"></canvas>' +
                '<div class="donut-center"><strong>' + recipe.calories + "</strong><span>kcal</span></div>" +
              "</div>" +
              '<ul class="macro-legend">' +
                '<li><span class="dot dot-p"></span>Protein <strong>' + recipe.nutrition.protein + "g</strong></li>" +
                '<li><span class="dot dot-c"></span>Carbs <strong>' + recipe.nutrition.carbs + "g</strong></li>" +
                '<li><span class="dot dot-f"></span>Fat <strong>' + recipe.nutrition.fat + "g</strong></li>" +
              "</ul>" +
            "</div>" +
          "</div>" +
          (recipe.tips
            ? '<div class="tips-card"><h4>💡 Chef\'s Tip</h4><p>' + PP.UI.escapeHTML(recipe.tips) + "</p></div>"
            : "") +
        "</aside>" +
      "</div>" +
      '<section class="modal-section steps-section">' +
        "<h3>Method</h3>" +
        '<ol class="detail-steps-list">' + stepsHTML + "</ol>" +
      "</section>";

    PP.UI.drawNutritionDonut(document.getElementById("nutrition-donut-canvas"), recipe.nutrition);
  }

  // ==================== COOKING MODE ====================
  function startCookingMode(recipe) {
    if (!recipe || !recipe.steps.length) return;
    clearCookingTimer();
    state.cooking.recipe = recipe;
    state.cooking.stepIndex = 0;
    loadStepTimer();

    const overlay = document.getElementById("cooking-mode-overlay");
    if (overlay) {
      overlay.classList.add("open");
      overlay.setAttribute("aria-hidden", "false");
    }
    renderCookingStep();
  }

  function closeCookingMode() {
    clearCookingTimer();
    const overlay = document.getElementById("cooking-mode-overlay");
    if (overlay) {
      overlay.classList.remove("open");
      overlay.setAttribute("aria-hidden", "true");
    }
    state.cooking.recipe = null;
  }

  function clearCookingTimer() {
    if (state.cooking.intervalId) {
      clearInterval(state.cooking.intervalId);
      state.cooking.intervalId = null;
    }
    state.cooking.timerRunning = false;
  }

  function loadStepTimer() {
    clearCookingTimer();
    const step = state.cooking.recipe.steps[state.cooking.stepIndex];
    state.cooking.timerSeconds = step && step.timer ? step.timer * 60 : 0;
  }

  function formatTimer(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return String(m).padStart(2, "0") + ":" + String(s).padStart(2, "0");
  }

  function renderCookingStep() {
    const c = state.cooking;
    if (!c.recipe) return;
    const steps = c.recipe.steps;
    const step = steps[c.stepIndex];

    document.getElementById("cooking-recipe-title").textContent = c.recipe.name;
    document.getElementById("cooking-step-counter").textContent =
      "Step " + (c.stepIndex + 1) + " of " + steps.length;
    document.getElementById("cooking-progress-bar").style.width =
      Math.round(((c.stepIndex + 1) / steps.length) * 100) + "%";
    document.getElementById("cooking-step-text").textContent = step.text;

    const timerBox = document.getElementById("cooking-timer-box");
    if (step.timer > 0) {
      timerBox.style.display = "flex";
      document.getElementById("cooking-timer-display").textContent = formatTimer(c.timerSeconds);
      document.getElementById("cooking-timer-toggle").textContent = c.timerRunning ? "⏸ Pause" : "▶ Start Timer";
    } else {
      timerBox.style.display = "none";
    }

    document.getElementById("cooking-prev-btn").disabled = c.stepIndex === 0;
    document.getElementById("cooking-next-btn").textContent =
      c.stepIndex === steps.length - 1 ? "Finish 🎉" : "Next →";
  }

  function toggleCookingTimer() {
    const c = state.cooking;
    if (c.timerRunning) {
      clearCookingTimer();
      renderCookingStep();
      return;
    }
    if (c.timerSeconds <= 0) {
      loadStepTimer();
    }
    c.timerRunning = true;
    c.intervalId = setInterval(function () {
      if (c.timerSeconds > 0) {
        c.timerSeconds--;
        const disp = document.getElementById("cooking-timer-display");
        if (disp) disp.textContent = formatTimer(c.timerSeconds);
      }
      if (c.timerSeconds <= 0) {
        clearCookingTimer();
        PP.UI.playTimerBeep();
        PP.UI.showToast("⏰ Step timer finished!", "success");
        renderCookingStep();
      }
    }, 1000);
    renderCookingStep();
  }

  // ==================== PANTRY VIEW ====================
  function renderPantryView() {
    const grid = document.getElementById("pantry-ingredient-grid");
    const countEl = document.getElementById("pantry-saved-count");
    if (!grid) return;

    if (countEl) countEl.textContent = state.pantryIds.length + " staples saved";

    const cats = Object.keys(PP.UI.CATEGORY_META);
    grid.innerHTML = cats
      .map(function (cat) {
        const meta = PP.UI.CATEGORY_META[cat];
        const items = state.ingredients.filter(function (i) {
          return i.category === cat && !i.staple;
        });
        if (!items.length) return "";
        return (
          '<div class="pantry-group">' +
            '<h3>' + meta.emoji + " " + meta.label + "</h3>" +
            '<div class="pantry-pills">' +
              items
                .map(function (ing) {
                  const active = state.pantryIds.indexOf(ing.id) >= 0;
                  return (
                    '<button type="button" class="picker-pill ' + (active ? "selected" : "") + '" data-toggle-pantry="' + PP.UI.escapeHTML(ing.id) + '">' +
                      "<span>" + ing.emoji + "</span>" +
                      "<span>" + PP.UI.escapeHTML(ing.name) + "</span>" +
                    "</button>"
                  );
                })
                .join("") +
            "</div>" +
          "</div>"
        );
      })
      .join("");
  }

  // ==================== SHOPPING LIST VIEW ====================
  function renderShoppingList() {
    const container = document.getElementById("shopping-list-container");
    if (!container) return;

    const items = PP.Storage.getShoppingList();
    if (!items.length) {
      container.innerHTML =
        '<div class="empty-state">' +
          '<div class="empty-emoji">🛒</div>' +
          "<h3>Your shopping list is empty</h3>" +
          "<p>Open any recipe and click \"Add Missing\" or generate a list from your Weekly Meal Planner.</p>" +
        "</div>";
      return;
    }

    const grouped = {};
    items.forEach(function (item) {
      const cat = item.category || "pantry";
      if (!grouped[cat]) grouped[cat] = [];
      grouped[cat].push(item);
    });

    container.innerHTML = Object.keys(grouped)
      .map(function (cat) {
        const meta = PP.UI.CATEGORY_META[cat] || { label: cat, emoji: "🛒" };
        return (
          '<div class="shopping-group">' +
            '<h3>' + meta.emoji + " " + meta.label + "</h3>" +
            '<ul class="shopping-items">' +
              grouped[cat]
                .map(function (item) {
                  const q = PP.Matcher.formatQuantity(item.amount, item.unit, 1);
                  return (
                    '<li class="shopping-item ' + (item.bought ? "bought" : "") + '">' +
                      '<label>' +
                        '<input type="checkbox" data-toggle-shop="' + PP.UI.escapeHTML(item.uid) + '" ' + (item.bought ? "checked" : "") + " />" +
                        '<span class="shop-name">' + item.emoji + " " + PP.UI.escapeHTML(item.name) + "</span>" +
                        '<span class="shop-qty">' + PP.UI.escapeHTML(q.amountText + (q.unitText ? " " + q.unitText : "")) + "</span>" +
                      "</label>" +
                      '<button type="button" class="shop-del" data-remove-shop="' + PP.UI.escapeHTML(item.uid) + '" aria-label="Remove item">×</button>' +
                    "</li>"
                  );
                })
                .join("") +
            "</ul>" +
          "</div>"
        );
      })
      .join("");
    updateShoppingBadge();
  }

  // ==================== MEAL PLANNER VIEW ====================
  const DAY_LABELS = {
    mon: "Monday",
    tue: "Tuesday",
    wed: "Wednesday",
    thu: "Thursday",
    fri: "Friday",
    sat: "Saturday",
    sun: "Sunday"
  };

  function renderMealPlanner() {
    const grid = document.getElementById("meal-planner-grid");
    if (!grid) return;

    const plan = PP.Storage.getMealPlan();
    grid.innerHTML = PP.Storage.DAYS.map(function (day) {
      const slotsHTML = PP.Storage.SLOTS.map(function (slot) {
        const rid = plan[day][slot];
        const recipe = rid ? state.recipeMap[rid] : null;
        if (recipe) {
          const art = PP.UI.getCoverArt(recipe);
          return (
            '<div class="meal-slot filled" data-day="' + day + '" data-slot="' + slot + '">' +
              '<span class="slot-label">' + slot + "</span>" +
              '<div class="slot-recipe" data-open-recipe="' + PP.UI.escapeHTML(recipe.id) + '">' +
                '<span>' + art.emoji + " " + PP.UI.escapeHTML(recipe.name) + "</span>" +
                "<small>⏱ " + recipe.totalTime + "m · " + recipe.calories + " kcal</small>" +
              "</div>" +
              '<button type="button" class="slot-clear" data-clear-slot="' + day + ":" + slot + '" aria-label="Remove meal">×</button>' +
            "</div>"
          );
        }
        return (
          '<button type="button" class="meal-slot empty" data-pick-slot="' + day + ":" + slot + '">' +
            '<span class="slot-label">' + slot + "</span>" +
            '<span class="slot-add">+ Add recipe</span>' +
          "</button>"
        );
      }).join("");

      return (
        '<div class="day-column">' +
          '<h3 class="day-title">' + DAY_LABELS[day] + "</h3>" +
          slotsHTML +
        "</div>"
      );
    }).join("");
  }

  function renderPlannerPickerList(query) {
    const list = document.getElementById("planner-picker-list");
    if (!list) return;
    const q = (query || "").trim().toLowerCase();
    const filtered = state.recipes.filter(function (r) {
      return !q || r.name.toLowerCase().indexOf(q) >= 0 || r.cuisine.toLowerCase().indexOf(q) >= 0;
    });
    list.innerHTML = filtered
      .map(function (r) {
        const art = PP.UI.getCoverArt(r);
        return (
          '<button type="button" class="planner-pick-item" data-assign-recipe="' + PP.UI.escapeHTML(r.id) + '">' +
            '<span>' + art.emoji + " " + PP.UI.escapeHTML(r.name) + "</span>" +
            "<small>" + PP.UI.escapeHTML(r.cuisine) + " · " + r.totalTime + "m</small>" +
          "</button>"
        );
      })
      .join("");
  }

  function openPlannerPickerModal(day, slot) {
    state.plannerTarget = { day: day, slot: slot };
    const modal = document.getElementById("planner-picker-modal");
    const title = document.getElementById("planner-picker-title");
    const search = document.getElementById("planner-picker-search");
    if (!modal) return;

    title.textContent = "Choose " + slot + " for " + DAY_LABELS[day];
    if (search) search.value = "";
    renderPlannerPickerList("");

    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    if (search) search.focus();
  }

  function closePlannerPickerModal() {
    const modal = document.getElementById("planner-picker-modal");
    if (modal) {
      modal.classList.remove("open");
      modal.setAttribute("aria-hidden", "true");
    }
    state.plannerTarget = null;
  }

  function generateWeeklyShoppingList() {
    const plan = PP.Storage.getMealPlan();
    const userSet = getEffectiveIngredientSet();
    const toAdd = [];

    PP.Storage.DAYS.forEach(function (day) {
      PP.Storage.SLOTS.forEach(function (slot) {
        const rid = plan[day][slot];
        const recipe = rid ? state.recipeMap[rid] : null;
        if (!recipe) return;
        recipe.ingredients.forEach(function (ri) {
          if (ri.optional || PP.Matcher.isStaple(ri.ref, state.ingredientMap)) return;
          if (userSet.has(ri.ref)) return;
          const meta = state.ingredientMap[ri.ref] || { name: ri.ref, emoji: "🛒", category: "pantry" };
          toAdd.push({
            ref: ri.ref,
            name: meta.name,
            emoji: meta.emoji,
            category: meta.category,
            amount: ri.amount || 1,
            unit: ri.unit || "pcs",
            recipeName: recipe.name
          });
        });
      });
    });

    if (!toAdd.length) {
      PP.UI.showToast("Add recipes to your meal plan first (or you already have everything)!", "info");
      return;
    }
    PP.Storage.addShoppingItems(toAdd);
    updateShoppingBadge();
    PP.UI.showToast("Added " + toAdd.length + " weekly ingredients to Shopping List!", "success");
    switchView("shopping");
  }

  // ==================== FAVORITES & RECENTLY VIEWED ====================
  function renderFavoritesView() {
    const favGrid = document.getElementById("favorites-grid");
    const recGrid = document.getElementById("recently-viewed-grid");
    const userSet = getEffectiveIngredientSet();
    const favIds = PP.Storage.getFavorites();
    const favSet = new Set(favIds);

    if (favGrid) {
      const favRecipes = favIds.map(function (id) { return state.recipeMap[id]; }).filter(Boolean);
      if (!favRecipes.length) {
        favGrid.innerHTML =
          '<div class="empty-state">' +
            '<div class="empty-emoji">💛</div>' +
            "<h3>No favorite recipes yet</h3>" +
            "<p>Tap the heart icon on any recipe card to save it here.</p>" +
          "</div>";
      } else {
        favGrid.innerHTML = favRecipes
          .map(function (r, i) {
            return PP.UI.renderRecipeCard(
              { recipe: r, match: PP.Matcher.evaluateRecipe(r, userSet, state.ingredientMap) },
              i,
              true,
              state.ingredientMap
            );
          })
          .join("");
      }
    }

    if (recGrid) {
      const recentIds = PP.Storage.getRecentlyViewed();
      const recentRecipes = recentIds.map(function (id) { return state.recipeMap[id]; }).filter(Boolean);
      if (!recentRecipes.length) {
        recGrid.innerHTML = '<p class="muted-note">Recipes you open will appear here for quick access.</p>';
      } else {
        recGrid.innerHTML = recentRecipes
          .map(function (r, i) {
            return PP.UI.renderRecipeCard(
              { recipe: r, match: PP.Matcher.evaluateRecipe(r, userSet, state.ingredientMap) },
              i,
              favSet.has(r.id),
              state.ingredientMap
            );
          })
          .join("");
      }
    }
  }

  // ==================== DATA VALIDATOR ====================
  function openValidatorModal() {
    const report = PP.XMLLoader.validateData(state.ingredients, state.ingredientMap, state.recipes);
    const modal = document.getElementById("validator-modal");
    const body = document.getElementById("validator-modal-body");
    if (!modal || !body) return;

    body.innerHTML =
      '<div class="validator-summary ' + (report.valid ? "valid" : "invalid") + '">' +
        "<strong>" + (report.valid ? "✅ All XML References Valid" : "❌ Validation Errors Found") + "</strong>" +
        "<p>Ingredients: " + report.stats.ingredientCount + " · Recipes: " + report.stats.recipeCount +
        " · Cross-refs checked: " + report.stats.checkedRefs + "</p>" +
      "</div>" +
      (report.errors.length
        ? '<ul class="validator-list error">' + report.errors.map(function (e) { return "<li>" + PP.UI.escapeHTML(e) + "</li>"; }).join("") + "</ul>"
        : "<p>Zero broken ingredient or substitute references.</p>") +
      (report.warnings.length
        ? '<ul class="validator-list warn">' + report.warnings.map(function (w) { return "<li>" + PP.UI.escapeHTML(w) + "</li>"; }).join("") + "</ul>"
        : "");

    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
  }

  // ==================== EVENT BINDING ====================
  function bindEvents() {
    // Theme
    const themeBtn = document.getElementById("theme-toggle");
    if (themeBtn) {
      themeBtn.addEventListener("click", function () {
        const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
        applyTheme(next);
      });
    }

    // Navigation
    document.querySelectorAll("[data-nav]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        switchView(btn.getAttribute("data-nav"));
      });
    });

    // Pantry include toggle
    const pantryIncludeCheck = document.getElementById("use-pantry-checkbox");
    if (pantryIncludeCheck) {
      pantryIncludeCheck.checked = state.usePantryInMatch;
      pantryIncludeCheck.addEventListener("change", function () {
        state.usePantryInMatch = pantryIncludeCheck.checked;
        PP.Storage.setUsePantryInMatch(state.usePantryInMatch);
        renderIngredientPicker();
        renderRecipeResults();
      });
    }

    // Clear kitchen search
    const clearKitchenBtn = document.getElementById("clear-kitchen-btn");
    if (clearKitchenBtn) {
      clearKitchenBtn.addEventListener("click", function () {
        state.kitchenIds = [];
        PP.Storage.setKitchen([]);
        renderKitchenChips();
        renderIngredientPicker();
        renderRecipeResults();
        PP.UI.showToast("Cleared fridge ingredients", "info");
      });
    }

    // Surprise Me
    const surpriseBtn = document.getElementById("surprise-me-btn");
    if (surpriseBtn) {
      surpriseBtn.addEventListener("click", function () {
        handleSurpriseMe(surpriseBtn);
      });
    }

    // Filter controls
    const bindSelectFilter = function (id, key) {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener("change", function () {
        state.filters[key] = el.value;
        renderRecipeResults();
      });
    };
    bindSelectFilter("filter-diet", "diet");
    bindSelectFilter("filter-cuisine", "cuisine");
    bindSelectFilter("filter-category", "category");
    bindSelectFilter("filter-difficulty", "difficulty");

    const sortEl = document.getElementById("sort-select");
    if (sortEl) {
      sortEl.addEventListener("change", function () {
        state.sortBy = sortEl.value;
        renderRecipeResults();
      });
    }

    const timeSlider = document.getElementById("filter-max-time");
    const timeVal = document.getElementById("filter-max-time-val");
    if (timeSlider && timeVal) {
      timeSlider.addEventListener("input", function () {
        state.filters.maxTime = parseInt(timeSlider.value, 10);
        timeVal.textContent = state.filters.maxTime >= MAX_TIME ? "Any" : state.filters.maxTime + "m";
        renderRecipeResults();
      });
    }

    const calSlider = document.getElementById("filter-max-cal");
    const calVal = document.getElementById("filter-max-cal-val");
    if (calSlider && calVal) {
      calSlider.addEventListener("input", function () {
        state.filters.maxCalories = parseInt(calSlider.value, 10);
        calVal.textContent = state.filters.maxCalories >= MAX_CAL ? "Any" : state.filters.maxCalories + " kcal";
        renderRecipeResults();
      });
    }

    const recipeTextSearch = document.getElementById("recipe-text-search");
    if (recipeTextSearch) {
      recipeTextSearch.addEventListener("input", function () {
        state.filters.query = recipeTextSearch.value;
        renderRecipeResults();
      });
    }

    const plannerPickerSearch = document.getElementById("planner-picker-search");
    if (plannerPickerSearch) {
      plannerPickerSearch.addEventListener("input", function () {
        renderPlannerPickerList(plannerPickerSearch.value);
      });
    }

    // Delegated clicks across app
    document.addEventListener("click", function (e) {
      const matchTab = e.target.closest("[data-match-mode]");
      if (matchTab) {
        state.matchMode = matchTab.getAttribute("data-match-mode");
        renderRecipeResults();
        return;
      }

      if (e.target.closest("#toggle-filters-btn")) {
        const bar = document.querySelector(".filters-bar");
        const btn = document.getElementById("toggle-filters-btn");
        if (bar && btn) {
          const open = bar.classList.toggle("expanded");
          btn.setAttribute("aria-expanded", String(open));
          btn.textContent = open ? "⚙️ Fewer filters" : "⚙️ More filters";
        }
        return;
      }

      if (e.target.closest("#howto-dismiss")) {
        const hb = document.getElementById("howto-banner");
        if (hb) hb.hidden = true;
        try { localStorage.setItem(HOWTO_KEY, "1"); } catch (err) { /* storage unavailable */ }
        return;
      }

      if (e.target.closest("#copy-ingredients-btn") && state.modalRecipeId) {
        const recipe = state.recipeMap[state.modalRecipeId];
        const scale = state.modalServings / (recipe.baseServings || 1);
        const lines = recipe.ingredients.map(function (ri) {
          const meta = state.ingredientMap[ri.ref] || { name: ri.ref };
          const q = PP.Matcher.formatQuantity(ri.amount, ri.unit, scale);
          return "- " + (q.amountText + " " + q.unitText).trim() + " " + meta.name.split(" (")[0] +
            (ri.note ? " (" + ri.note + ")" : "") + (ri.optional ? " [optional]" : "");
        });
        const text = recipe.name + " - ingredients for " + state.modalServings + " servings\n" + lines.join("\n");
        const done = function () { PP.UI.showToast("Ingredient list copied 📋", "success"); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, function () { PP.UI.showToast("Could not copy. Select the list and copy it manually.", "warn"); });
        } else {
          PP.UI.showToast("Copy is not available in this browser.", "warn");
        }
        return;
      }

      const presetBtn = e.target.closest("[data-preset]");
      if (presetBtn) {
        const key = presetBtn.getAttribute("data-preset");
        if (PRESETS[key]) {
          state.kitchenIds = PRESETS[key].slice();
          PP.Storage.setKitchen(state.kitchenIds);
          renderKitchenChips();
          renderIngredientPicker();
          renderRecipeResults();
          PP.UI.showToast("Loaded " + presetBtn.textContent.trim() + "!", "success");
        }
        return;
      }
      const removeKitchen = e.target.closest("[data-remove-kitchen]");
      if (removeKitchen) {
        toggleKitchenIngredient(removeKitchen.getAttribute("data-remove-kitchen"));
        return;
      }

      const pickerCat = e.target.closest("[data-picker-cat]");
      if (pickerCat) {
        state.activeCategoryTab = pickerCat.getAttribute("data-picker-cat");
        renderIngredientPicker();
        return;
      }

      const toggleKitchen = e.target.closest("[data-toggle-kitchen]");
      if (toggleKitchen) {
        toggleKitchenIngredient(toggleKitchen.getAttribute("data-toggle-kitchen"));
        return;
      }

      const togglePantry = e.target.closest("[data-toggle-pantry]");
      if (togglePantry) {
        state.pantryIds = PP.Storage.togglePantryItem(togglePantry.getAttribute("data-toggle-pantry"));
        renderPantryView();
        renderKitchenChips();
        renderIngredientPicker();
        renderRecipeResults();
        return;
      }

      const clearFilter = e.target.closest("[data-clear-filter]");
      if (clearFilter) {
        const key = clearFilter.getAttribute("data-clear-filter");
        if (key === "all") {
          state.filters = { diet: "all", cuisine: "all", category: "all", difficulty: "all", maxTime: MAX_TIME, maxCalories: MAX_CAL, query: "" };
          document.getElementById("filter-diet").value = "all";
          document.getElementById("filter-cuisine").value = "all";
          document.getElementById("filter-category").value = "all";
          document.getElementById("filter-difficulty").value = "all";
          document.getElementById("filter-max-time").value = MAX_TIME;
          document.getElementById("filter-max-time-val").textContent = "Any";
          document.getElementById("filter-max-cal").value = MAX_CAL;
          document.getElementById("filter-max-cal-val").textContent = "Any";
          const rts = document.getElementById("recipe-text-search");
          if (rts) rts.value = "";
        } else if (key === "query") {
          state.filters.query = "";
          const rts = document.getElementById("recipe-text-search");
          if (rts) rts.value = "";
        } else if (key === "maxTime") {
          state.filters.maxTime = MAX_TIME;
          document.getElementById("filter-max-time").value = MAX_TIME;
          document.getElementById("filter-max-time-val").textContent = "Any";
        } else if (key === "maxCalories") {
          state.filters.maxCalories = MAX_CAL;
          document.getElementById("filter-max-cal").value = MAX_CAL;
          document.getElementById("filter-max-cal-val").textContent = "Any";
        } else {
          state.filters[key] = "all";
          const sel = document.getElementById("filter-" + key);
          if (sel) sel.value = "all";
        }
        renderRecipeResults();
        return;
      }

      if (e.target.id === "empty-reset-filters") {
        document.querySelector('[data-clear-filter="all"]')?.click();
        state.filters = { diet: "all", cuisine: "all", category: "all", difficulty: "all", maxTime: MAX_TIME, maxCalories: MAX_CAL, query: "" };
        renderRecipeResults();
        return;
      }

      const favBtn = e.target.closest('[data-action="toggle-fav"]');
      if (favBtn) {
        e.stopPropagation();
        const rid = favBtn.getAttribute("data-recipe-id");
        const res = PP.Storage.toggleFavorite(rid);
        PP.UI.showToast(res.added ? "Saved to Favorites ♥" : "Removed from Favorites", res.added ? "success" : "info");
        renderRecipeResults();
        if (state.activeView === "favorites") renderFavoritesView();
        return;
      }

      const card = e.target.closest(".recipe-card, [data-open-recipe]");
      if (card) {
        const rid = card.getAttribute("data-recipe-id") || card.getAttribute("data-open-recipe");
        if (rid) openRecipeModal(rid);
        return;
      }

      if (e.target.id === "close-recipe-modal" || e.target.id === "recipe-modal") {
        closeRecipeModal();
        return;
      }

      if (e.target.id === "servings-minus" && state.modalServings > 1) {
        state.modalServings--;
        renderRecipeModal();
        return;
      }

      if (e.target.id === "servings-plus" && state.modalServings < 24) {
        state.modalServings++;
        renderRecipeModal();
        return;
      }

      if (e.target.id === "modal-fav-btn" && state.modalRecipeId) {
        const res = PP.Storage.toggleFavorite(state.modalRecipeId);
        PP.UI.showToast(res.added ? "Saved to Favorites ♥" : "Removed from Favorites", res.added ? "success" : "info");
        renderRecipeModal();
        renderRecipeResults();
        return;
      }

      if (e.target.id === "add-missing-shopping-btn" && state.modalRecipeId) {
        const recipe = state.recipeMap[state.modalRecipeId];
        const match = PP.Matcher.evaluateRecipe(recipe, getEffectiveIngredientSet(), state.ingredientMap);
        const scale = state.modalServings / (recipe.baseServings || 1);
        const itemsToAdd = match.missingItems.map(function (m) {
          return {
            ref: m.ref,
            name: m.name,
            emoji: m.emoji,
            category: m.category,
            amount: Number((m.amount * scale).toFixed(2)) || 1,
            unit: m.unit || "pcs",
            recipeName: recipe.name
          };
        });
        PP.Storage.addShoppingItems(itemsToAdd);
        updateShoppingBadge();
        PP.UI.showToast("Added " + itemsToAdd.length + " missing items to Shopping List 🛒", "success");
        return;
      }

      if (e.target.id === "start-cooking-btn" && state.modalRecipeId) {
        const recipe = state.recipeMap[state.modalRecipeId];
        closeRecipeModal();
        startCookingMode(recipe);
        return;
      }

      const removeShop = e.target.closest("[data-remove-shop]");
      if (removeShop) {
        PP.Storage.removeShoppingItem(removeShop.getAttribute("data-remove-shop"));
        renderShoppingList();
        return;
      }

      const pickSlot = e.target.closest("[data-pick-slot]");
      if (pickSlot) {
        const parts = pickSlot.getAttribute("data-pick-slot").split(":");
        openPlannerPickerModal(parts[0], parts[1]);
        return;
      }

      const clearSlot = e.target.closest("[data-clear-slot]");
      if (clearSlot) {
        const parts = clearSlot.getAttribute("data-clear-slot").split(":");
        PP.Storage.setMealSlot(parts[0], parts[1], null);
        renderMealPlanner();
        return;
      }

      const assignRecipe = e.target.closest("[data-assign-recipe]");
      if (assignRecipe && state.plannerTarget) {
        const rid = assignRecipe.getAttribute("data-assign-recipe");
        PP.Storage.setMealSlot(state.plannerTarget.day, state.plannerTarget.slot, rid);
        closePlannerPickerModal();
        renderMealPlanner();
        PP.UI.showToast("Added to Meal Plan 📅", "success");
        return;
      }

      if (e.target.id === "close-planner-picker" || e.target.id === "planner-picker-modal") {
        closePlannerPickerModal();
        return;
      }

      if (e.target.id === "close-validator-modal" || e.target.id === "validator-modal") {
        const vm = document.getElementById("validator-modal");
        if (vm) {
          vm.classList.remove("open");
          vm.setAttribute("aria-hidden", "true");
        }
        return;
      }
    });

    // Shopping checkbox change
    document.addEventListener("change", function (e) {
      const shopCheck = e.target.closest("[data-toggle-shop]");
      if (shopCheck) {
        PP.Storage.toggleShoppingItem(shopCheck.getAttribute("data-toggle-shop"));
        renderShoppingList();
      }
    });

    // Shopping actions
    document.getElementById("clear-bought-btn")?.addEventListener("click", function () {
      PP.Storage.clearBoughtShoppingItems();
      renderShoppingList();
      PP.UI.showToast("Cleared bought items", "info");
    });

    document.getElementById("copy-shopping-btn")?.addEventListener("click", function () {
      const items = PP.Storage.getShoppingList();
      if (!items.length) return PP.UI.showToast("Shopping list is empty", "warn");
      const text = items
        .map(function (it) {
          const q = PP.Matcher.formatQuantity(it.amount, it.unit, 1);
          return (it.bought ? "[x] " : "[ ] ") + it.name + " - " + q.amountText + " " + q.unitText;
        })
        .join("\n");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          PP.UI.showToast("Shopping list copied to clipboard 📋", "success");
        });
      } else {
        PP.UI.showToast("Copy supported in HTTPS/localhost browsers", "info");
      }
    });

    document.getElementById("download-xml-btn")?.addEventListener("click", function () {
      const items = PP.Storage.getShoppingList();
      if (!items.length) return PP.UI.showToast("Shopping list is empty", "warn");
      const xml = PP.UI.generateShoppingXML(items);
      const blob = new Blob([xml], { type: "application/xml" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "pantrypal-shopping-list.xml";
      a.click();
      URL.revokeObjectURL(url);
      PP.UI.showToast("Downloaded pantrypal-shopping-list.xml ⬇️", "success");
    });

    // Meal planner actions
    document.getElementById("generate-weekly-list-btn")?.addEventListener("click", generateWeeklyShoppingList);
    document.getElementById("clear-meal-plan-btn")?.addEventListener("click", function () {
      PP.Storage.clearMealPlan();
      renderMealPlanner();
      PP.UI.showToast("Cleared weekly meal plan", "info");
    });

    // Pantry actions
    document.getElementById("clear-pantry-btn")?.addEventListener("click", function () {
      state.pantryIds = [];
      PP.Storage.setPantry([]);
      renderPantryView();
      renderKitchenChips();
      renderRecipeResults();
      PP.UI.showToast("Cleared pantry staples", "info");
    });

    // Cooking Mode controls
    document.getElementById("cooking-exit-btn")?.addEventListener("click", closeCookingMode);
    document.getElementById("cooking-prev-btn")?.addEventListener("click", function () {
      if (state.cooking.stepIndex > 0) {
        state.cooking.stepIndex--;
        loadStepTimer();
        renderCookingStep();
      }
    });
    document.getElementById("cooking-next-btn")?.addEventListener("click", function () {
      if (!state.cooking.recipe) return;
      if (state.cooking.stepIndex < state.cooking.recipe.steps.length - 1) {
        state.cooking.stepIndex++;
        loadStepTimer();
        renderCookingStep();
      } else {
        closeCookingMode();
        PP.UI.showToast("Bon appétit! Dish completed 🎉", "success");
      }
    });
    document.getElementById("cooking-timer-toggle")?.addEventListener("click", toggleCookingTimer);
    document.getElementById("cooking-timer-reset")?.addEventListener("click", function () {
      loadStepTimer();
      renderCookingStep();
    });

    // Validator button
    document.getElementById("open-validator-btn")?.addEventListener("click", openValidatorModal);

    // Keyboard shortcuts
    document.addEventListener("keydown", function (e) {
      const cookingOpen = document.getElementById("cooking-mode-overlay")?.classList.contains("open");
      if (cookingOpen) {
        if (e.key === "ArrowRight") document.getElementById("cooking-next-btn")?.click();
        if (e.key === "ArrowLeft") document.getElementById("cooking-prev-btn")?.click();
        if (e.key === "Escape") closeCookingMode();
        return;
      }

      if (e.key === "Escape") {
        closeRecipeModal();
        closePlannerPickerModal();
        document.getElementById("validator-modal")?.classList.remove("open");
        return;
      }

      const tag = document.activeElement ? document.activeElement.tagName : "";
      if ((e.key === "v" || e.key === "V") && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        openValidatorModal();
      }
    });
  }

  // ==================== INIT ====================
  async function init() {
    applyTheme(PP.Storage.getTheme());

    state.kitchenIds = PP.Storage.getKitchen();
    state.pantryIds = PP.Storage.getPantry();
    state.usePantryInMatch = PP.Storage.getUsePantryInMatch();

    try {
      if (localStorage.getItem(HOWTO_KEY) === "1") {
        const hb = document.getElementById("howto-banner");
        if (hb) hb.hidden = true;
      }
    } catch (err) { /* storage unavailable */ }

    const grid = document.getElementById("recipe-results-grid");
    if (grid) {
      grid.innerHTML = Array(6)
        .fill('<div class="skeleton-card"></div>')
        .join("");
    }

    try {
      const data = await PP.XMLLoader.loadAll();
      state.ingredients = data.ingredients;
      state.ingredientMap = data.ingredientMap;
      state.recipes = data.recipes;
      state.recipes.forEach(function (r) {
        state.recipeMap[r.id] = r;
      });

      populateCuisineFilter();
      setupAutocomplete();
      bindEvents();
      renderKitchenChips();
      renderIngredientPicker();
      renderRecipeResults();
      updateShoppingBadge();

      const report = PP.XMLLoader.validateData(state.ingredients, state.ingredientMap, state.recipes);
      if (!report.valid) {
        console.warn("[PantryPal] XML Validation Issues:", report.errors);
      }
    } catch (err) {
      console.error("[PantryPal] Failed to load XML data:", err);
      if (grid) {
        grid.innerHTML =
          '<div class="empty-state">' +
            '<div class="empty-emoji">⚠️</div>' +
            "<h3>Could not load recipe data</h3>" +
            "<p>" + PP.UI.escapeHTML(err.message) + "</p>" +
          "</div>";
      }
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})(window);
