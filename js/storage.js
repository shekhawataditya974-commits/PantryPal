/**
 * PantryPal - LocalStorage Persistence Layer
 * Manages pantry staples, active kitchen ingredients, favorites,
 * recently viewed recipes, shopping list, weekly meal plan, and theme.
 */
(function (global) {
  "use strict";

  global.PantryPal = global.PantryPal || {};

  const KEYS = {
    PANTRY: "pantrypal_pantry",
    KITCHEN: "pantrypal_kitchen",
    USE_PANTRY: "pantrypal_use_pantry",
    FAVORITES: "pantrypal_favorites",
    RECENT: "pantrypal_recent",
    SHOPPING: "pantrypal_shopping",
    MEAL_PLAN: "pantrypal_meal_plan",
    THEME: "pantrypal_theme"
  };

  const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const SLOTS = ["breakfast", "lunch", "dinner"];

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (err) {
      console.warn("Storage read error for", key, err);
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.warn("Storage write error for", key, err);
    }
  }

  function createEmptyMealPlan() {
    const plan = {};
    DAYS.forEach(function (day) {
      plan[day] = { breakfast: null, lunch: null, dinner: null };
    });
    return plan;
  }

  const Storage = {
    DAYS: DAYS,
    SLOTS: SLOTS,

    // --- Theme ---
    getTheme: function () {
      try {
        return localStorage.getItem(KEYS.THEME) || "light";
      } catch (e) {
        return "light";
      }
    },
    setTheme: function (theme) {
      try {
        localStorage.setItem(KEYS.THEME, theme);
      } catch (e) {
        // ignore
      }
    },

    // --- Active Kitchen Search Ingredients ---
    getKitchen: function () {
      return readJSON(KEYS.KITCHEN, []);
    },
    setKitchen: function (ids) {
      writeJSON(KEYS.KITCHEN, Array.from(new Set(ids)));
    },

    // --- Permanent Pantry ---
    getPantry: function () {
      return readJSON(KEYS.PANTRY, [
        "onion",
        "tomato",
        "garlic",
        "ginger",
        "turmeric",
        "cumin-seeds",
        "red-chili-powder",
        "vegetable-oil",
        "butter"
      ]);
    },
    setPantry: function (ids) {
      writeJSON(KEYS.PANTRY, Array.from(new Set(ids)));
    },
    togglePantryItem: function (id) {
      const list = this.getPantry();
      const idx = list.indexOf(id);
      if (idx >= 0) {
        list.splice(idx, 1);
      } else {
        list.push(id);
      }
      this.setPantry(list);
      return list;
    },
    getUsePantryInMatch: function () {
      return readJSON(KEYS.USE_PANTRY, true);
    },
    setUsePantryInMatch: function (val) {
      writeJSON(KEYS.USE_PANTRY, Boolean(val));
    },

    // --- Favorites ---
    getFavorites: function () {
      return readJSON(KEYS.FAVORITES, []);
    },
    isFavorite: function (recipeId) {
      return this.getFavorites().indexOf(recipeId) >= 0;
    },
    toggleFavorite: function (recipeId) {
      const favs = this.getFavorites();
      const idx = favs.indexOf(recipeId);
      let added = false;
      if (idx >= 0) {
        favs.splice(idx, 1);
      } else {
        favs.unshift(recipeId);
        added = true;
      }
      writeJSON(KEYS.FAVORITES, favs);
      return { favorites: favs, added: added };
    },

    // --- Recently Viewed ---
    getRecentlyViewed: function () {
      return readJSON(KEYS.RECENT, []);
    },
    addRecentlyViewed: function (recipeId) {
      const list = this.getRecentlyViewed().filter(function (id) {
        return id !== recipeId;
      });
      list.unshift(recipeId);
      const trimmed = list.slice(0, 10);
      writeJSON(KEYS.RECENT, trimmed);
      return trimmed;
    },

    // --- Shopping List ---
    getShoppingList: function () {
      return readJSON(KEYS.SHOPPING, []);
    },
    saveShoppingList: function (items) {
      writeJSON(KEYS.SHOPPING, items);
    },
    addShoppingItems: function (newItems) {
      const current = this.getShoppingList();
      let addedCount = 0;

      newItems.forEach(function (item) {
        const existing = current.find(function (c) {
          return c.ref === item.ref && !c.bought && c.unit === item.unit;
        });
        if (existing) {
          existing.amount = Number((Number(existing.amount) + Number(item.amount)).toFixed(2));
          if (item.recipeName && existing.recipes.indexOf(item.recipeName) === -1) {
            existing.recipes.push(item.recipeName);
          }
        } else {
          current.push({
            uid: item.ref + "_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
            ref: item.ref,
            name: item.name,
            emoji: item.emoji || "🛒",
            category: item.category || "pantry",
            amount: Number(item.amount) || 1,
            unit: item.unit || "pcs",
            bought: false,
            recipes: item.recipeName ? [item.recipeName] : []
          });
          addedCount++;
        }
      });

      this.saveShoppingList(current);
      return { list: current, addedCount: addedCount };
    },
    toggleShoppingItem: function (uid) {
      const list = this.getShoppingList().map(function (item) {
        if (item.uid === uid) {
          item.bought = !item.bought;
        }
        return item;
      });
      this.saveShoppingList(list);
      return list;
    },
    removeShoppingItem: function (uid) {
      const list = this.getShoppingList().filter(function (item) {
        return item.uid !== uid;
      });
      this.saveShoppingList(list);
      return list;
    },
    clearBoughtShoppingItems: function () {
      const list = this.getShoppingList().filter(function (item) {
        return !item.bought;
      });
      this.saveShoppingList(list);
      return list;
    },
    clearAllShoppingItems: function () {
      this.saveShoppingList([]);
      return [];
    },

    // --- Weekly Meal Plan ---
    getMealPlan: function () {
      const saved = readJSON(KEYS.MEAL_PLAN, null);
      if (!saved) return createEmptyMealPlan();
      const base = createEmptyMealPlan();
      DAYS.forEach(function (day) {
        if (saved[day]) {
          SLOTS.forEach(function (slot) {
            base[day][slot] = saved[day][slot] || null;
          });
        }
      });
      return base;
    },
    setMealSlot: function (day, slot, recipeId) {
      const plan = this.getMealPlan();
      if (plan[day] && SLOTS.indexOf(slot) >= 0) {
        plan[day][slot] = recipeId || null;
        writeJSON(KEYS.MEAL_PLAN, plan);
      }
      return plan;
    },
    clearMealPlan: function () {
      const empty = createEmptyMealPlan();
      writeJSON(KEYS.MEAL_PLAN, empty);
      return empty;
    }
  };

  global.PantryPal.Storage = Storage;
})(window);
