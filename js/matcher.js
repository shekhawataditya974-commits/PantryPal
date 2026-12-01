/**
 * PantryPal - Smart Matching, Ranking & Quantity Scaling Engine
 */
(function (global) {
  "use strict";

  global.PantryPal = global.PantryPal || {};

  const ALWAYS_STAPLES = new Set(["salt", "water"]);

  function isStaple(ref, ingredientMap) {
    if (ALWAYS_STAPLES.has(ref)) return true;
    const ing = ingredientMap[ref];
    return Boolean(ing && ing.staple);
  }

  /**
   * Formats a numeric quantity into kitchen-friendly fractions and converts
   * large gram/ml quantities to kg/l or tsp to tbsp when appropriate.
   */
  function formatQuantity(baseAmount, unit, scaleFactor) {
    if (!baseAmount) return { amountText: "", unitText: unit || "" };

    let qty = baseAmount * (scaleFactor || 1);
    let finalUnit = unit || "";

    if (finalUnit === "g" && qty >= 1000) {
      qty = qty / 1000;
      finalUnit = "kg";
    } else if (finalUnit === "ml" && qty >= 1000) {
      qty = qty / 1000;
      finalUnit = "l";
    } else if (finalUnit === "tsp" && qty >= 3 && Math.abs(qty / 3 - Math.round((qty / 3) * 4) / 4) < 0.05) {
      qty = qty / 3;
      finalUnit = "tbsp";
    }

    const rounded = Math.round(qty * 100) / 100;
    const whole = Math.floor(rounded);
    const frac = rounded - whole;

    const fractionMap = [
      { val: 0.25, str: "¼" },
      { val: 0.33, str: "⅓" },
      { val: 0.5, str: "½" },
      { val: 0.67, str: "⅔" },
      { val: 0.75, str: "¾" }
    ];

    let fracStr = "";
    for (let i = 0; i < fractionMap.length; i++) {
      if (Math.abs(frac - fractionMap[i].val) < 0.06) {
        fracStr = fractionMap[i].str;
        break;
      }
    }

    let amountText;
    if (frac < 0.06) {
      amountText = String(whole || (rounded > 0 ? rounded : 0));
    } else if (frac > 0.94) {
      amountText = String(whole + 1);
    } else if (fracStr) {
      amountText = whole > 0 ? whole + " " + fracStr : fracStr;
    } else {
      amountText = Number.isInteger(rounded) ? String(rounded) : String(Number(rounded.toFixed(1)));
    }

    return { amountText: amountText, unitText: finalUnit };
  }

  /**
   * Evaluates a single recipe against the user's available ingredients.
   * Ignores optional ingredients and always-assumed staples (salt, water).
   */
  function evaluateRecipe(recipe, userIngredientSet, ingredientMap) {
    const required = recipe.ingredients.filter(function (ing) {
      return !ing.optional && !isStaple(ing.ref, ingredientMap);
    });

    const haveIds = [];
    const missingItems = [];
    let substituteBoost = 0;

    required.forEach(function (ing) {
      if (userIngredientSet.has(ing.ref)) {
        haveIds.push(ing.ref);
      } else {
        const meta = ingredientMap[ing.ref] || { name: ing.ref, emoji: "🥘", substitutes: [] };
        const availableSubs = (meta.substitutes || [])
          .filter(function (subRef) { return userIngredientSet.has(subRef); })
          .map(function (subRef) {
            const subMeta = ingredientMap[subRef] || { id: subRef, name: subRef, emoji: "🔄" };
            return { ref: subRef, name: subMeta.name, emoji: subMeta.emoji };
          });

        if (availableSubs.length > 0) {
          substituteBoost += 0.25;
        }

        missingItems.push({
          ref: ing.ref,
          name: meta.name,
          emoji: meta.emoji,
          amount: ing.amount,
          unit: ing.unit,
          category: meta.category || "pantry",
          substitutesAvailable: availableSubs
        });
      }
    });

    const neededCount = required.length;
    const haveCount = haveIds.length;
    const matchPercent = neededCount === 0 ? 100 : Math.round((haveCount / neededCount) * 100);

    return {
      matchPercent: matchPercent,
      haveCount: haveCount,
      neededCount: neededCount,
      haveIds: haveIds,
      missingItems: missingItems,
      substituteBoost: substituteBoost
    };
  }

  function rankAndFilter(recipes, userIngredientSet, ingredientMap, filters, sortBy) {
    const evaluated = recipes
      .map(function (recipe) {
        return {
          recipe: recipe,
          match: evaluateRecipe(recipe, userIngredientSet, ingredientMap)
        };
      })
      .filter(function (entry) {
        const r = entry.recipe;
        if (filters.diet && filters.diet !== "all") {
          if (filters.diet === "veg") {
            // Veg includes veg, vegan, and jain-friendly
            if (r.diet === "non-veg") return false;
          } else if (r.diet !== filters.diet) {
            return false;
          }
        }
        if (filters.cuisine && filters.cuisine !== "all" && r.cuisine.toLowerCase() !== filters.cuisine.toLowerCase()) {
          return false;
        }
        if (filters.category && filters.category !== "all" && r.category !== filters.category) {
          return false;
        }
        if (filters.difficulty && filters.difficulty !== "all" && r.difficulty !== filters.difficulty) {
          return false;
        }
        if (filters.maxTime && r.totalTime > filters.maxTime) {
          return false;
        }
        if (filters.maxCalories && r.calories > filters.maxCalories) {
          return false;
        }
        if (filters.favoritesOnly && filters.favoriteSet && !filters.favoriteSet.has(r.id)) {
          return false;
        }
        if (filters.query && filters.query.trim()) {
          const q = filters.query.trim().toLowerCase();
          const inName = r.name.toLowerCase().indexOf(q) >= 0;
          const inCuisine = r.cuisine.toLowerCase().indexOf(q) >= 0;
          const inTags = r.tags.some(function (t) { return t.toLowerCase().indexOf(q) >= 0; });
          const inIngredients = r.ingredients.some(function (ri) {
            const meta = ingredientMap[ri.ref];
            return meta && meta.name.toLowerCase().indexOf(q) >= 0;
          });
          if (!inName && !inCuisine && !inTags && !inIngredients) return false;
        }
        return true;
      });

    evaluated.sort(function (a, b) {
      if (sortBy === "quickest") {
        if (a.recipe.totalTime !== b.recipe.totalTime) return a.recipe.totalTime - b.recipe.totalTime;
        return b.match.matchPercent - a.match.matchPercent;
      }
      if (sortBy === "fewest-missing") {
        if (a.match.missingItems.length !== b.match.missingItems.length) {
          return a.match.missingItems.length - b.match.missingItems.length;
        }
        return b.match.matchPercent - a.match.matchPercent;
      }
      if (sortBy === "lowest-calories") {
        if (a.recipe.calories !== b.recipe.calories) return a.recipe.calories - b.recipe.calories;
        return b.match.matchPercent - a.match.matchPercent;
      }
      // Default: best-match
      const scoreA = a.match.matchPercent + a.match.substituteBoost;
      const scoreB = b.match.matchPercent + b.match.substituteBoost;
      if (Math.abs(scoreB - scoreA) > 0.01) return scoreB - scoreA;
      if (a.match.missingItems.length !== b.match.missingItems.length) {
        return a.match.missingItems.length - b.match.missingItems.length;
      }
      return a.recipe.totalTime - b.recipe.totalTime;
    });

    return evaluated;
  }

  global.PantryPal.Matcher = {
    isStaple: isStaple,
    formatQuantity: formatQuantity,
    evaluateRecipe: evaluateRecipe,
    rankAndFilter: rankAndFilter
  };
})(window);
