/**
 * PantryPal - XML Loader & Validator
 * Fetches data/ingredients.xml and data/recipes.xml, parses with DOMParser,
 * and falls back to PantryPal.FallbackData when opened via file://.
 */
(function (global) {
  "use strict";

  global.PantryPal = global.PantryPal || {};

  function parseXMLString(xmlText, label) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, "application/xml");
    const parseError = doc.querySelector("parsererror");
    if (parseError) {
      throw new Error("Invalid XML in " + label + ": " + parseError.textContent);
    }
    return doc;
  }

  function getText(parent, tagName, fallback) {
    const el = parent.querySelector(tagName);
    return el ? el.textContent.trim() : (fallback !== undefined ? fallback : "");
  }

  function getNumber(parent, tagName, fallback) {
    const raw = getText(parent, tagName, "");
    const num = parseFloat(raw);
    return Number.isFinite(num) ? num : (fallback || 0);
  }

  function parseIngredients(doc) {
    const nodes = Array.from(doc.querySelectorAll("ingredients > ingredient"));
    const ingredients = [];
    const ingredientMap = {};

    nodes.forEach(function (node) {
      const id = node.getAttribute("id");
      if (!id) return;

      const substitutes = Array.from(node.querySelectorAll("substitute"))
        .map(function (s) {
          return s.getAttribute("ref");
        })
        .filter(Boolean);

      const item = {
        id: id,
        name: node.getAttribute("name") || id,
        category: node.getAttribute("category") || "pantry",
        emoji: node.getAttribute("emoji") || "🥘",
        staple: node.getAttribute("staple") === "true",
        substitutes: substitutes
      };

      ingredients.push(item);
      ingredientMap[id] = item;
    });

    return { ingredients: ingredients, ingredientMap: ingredientMap };
  }

  function parseRecipes(doc, ingredientMap) {
    const nodes = Array.from(doc.querySelectorAll("recipes > recipe"));
    const recipes = [];

    nodes.forEach(function (node) {
      const id = node.getAttribute("id");
      if (!id) return;

      const prepTime = getNumber(node, "prepTime", 0);
      const cookTime = getNumber(node, "cookTime", 0);
      const tagsRaw = getText(node, "tags", "");
      const tags = tagsRaw
        ? tagsRaw.split(",").map(function (t) { return t.trim(); }).filter(Boolean)
        : [];

      const ingredients = Array.from(node.querySelectorAll("ingredients > ingredient")).map(function (ing) {
        const ref = ing.getAttribute("ref");
        if (!ingredientMap[ref]) {
          console.warn("[PantryPal] Recipe '" + id + "' references unknown ingredient '" + ref + "'");
        }
        return {
          ref: ref,
          amount: parseFloat(ing.getAttribute("amount")) || 0,
          unit: ing.getAttribute("unit") || "",
          note: ing.getAttribute("note") || "",
          optional: ing.getAttribute("optional") === "true"
        };
      });

      const steps = Array.from(node.querySelectorAll("steps > step"))
        .map(function (st) {
          const timerAttr = st.getAttribute("timer");
          const timer = timerAttr ? parseInt(timerAttr, 10) : 0;
          return {
            order: parseInt(st.getAttribute("order"), 10) || 0,
            timer: Number.isFinite(timer) && timer > 0 ? timer : 0,
            text: st.textContent.trim()
          };
        })
        .sort(function (a, b) { return a.order - b.order; });

      const nutritionEl = node.querySelector("nutrition");
      const nutrition = {
        protein: nutritionEl ? parseFloat(nutritionEl.getAttribute("protein")) || 0 : 0,
        carbs: nutritionEl ? parseFloat(nutritionEl.getAttribute("carbs")) || 0 : 0,
        fat: nutritionEl ? parseFloat(nutritionEl.getAttribute("fat")) || 0 : 0
      };

      recipes.push({
        id: id,
        name: getText(node, "name", id),
        emoji: getText(node, "emoji", ""),
        cuisine: getText(node, "cuisine", "World"),
        category: getText(node, "category", "lunch").toLowerCase(),
        diet: getText(node, "diet", "veg").toLowerCase(),
        difficulty: getText(node, "difficulty", "easy").toLowerCase(),
        prepTime: prepTime,
        cookTime: cookTime,
        totalTime: prepTime + cookTime,
        baseServings: getNumber(node, "baseServings", 2),
        calories: getNumber(node, "calories", 250),
        tags: tags,
        description: getText(node, "description", ""),
        ingredients: ingredients,
        steps: steps,
        tips: getText(node, "tips", ""),
        nutrition: nutrition
      });
    });

    return recipes;
  }

  async function fetchTextWithFallback(url, fallbackText) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error("HTTP " + res.status + " for " + url);
      }
      return { text: await res.text(), source: "fetch" };
    } catch (err) {
      if (fallbackText) {
        return { text: fallbackText, source: "fallback" };
      }
      throw err;
    }
  }

  const XMLLoader = {
    loadAll: async function () {
      const fallback = global.PantryPal.FallbackData || {};
      const results = await Promise.all([
        fetchTextWithFallback("data/ingredients.xml", fallback.ingredientsXML),
        fetchTextWithFallback("data/recipes.xml", fallback.recipesXML)
      ]);

      const ingDoc = parseXMLString(results[0].text, "ingredients.xml");
      const recDoc = parseXMLString(results[1].text, "recipes.xml");

      const parsedIngredients = parseIngredients(ingDoc);
      const recipes = parseRecipes(recDoc, parsedIngredients.ingredientMap);

      return {
        ingredients: parsedIngredients.ingredients,
        ingredientMap: parsedIngredients.ingredientMap,
        recipes: recipes,
        source: results[0].source === "fallback" || results[1].source === "fallback" ? "fallback" : "fetch"
      };
    },

    validateData: function (ingredients, ingredientMap, recipes) {
      const errors = [];
      const warnings = [];
      let checkedRefs = 0;

      ingredients.forEach(function (ing) {
        ing.substitutes.forEach(function (subRef) {
          checkedRefs++;
          if (!ingredientMap[subRef]) {
            errors.push("Ingredient '" + ing.id + "' has unknown substitute ref '" + subRef + "'");
          }
        });
      });

      recipes.forEach(function (recipe) {
        if (!recipe.name) errors.push("Recipe '" + recipe.id + "' is missing <name>");
        if (!recipe.ingredients.length) warnings.push("Recipe '" + recipe.id + "' has 0 ingredients");
        if (!recipe.steps.length) errors.push("Recipe '" + recipe.id + "' has 0 steps");

        recipe.ingredients.forEach(function (ri) {
          checkedRefs++;
          if (!ingredientMap[ri.ref]) {
            errors.push("Recipe '" + recipe.id + "' references missing ingredient '" + ri.ref + "'");
          }
        });
      });

      return {
        valid: errors.length === 0,
        errors: errors,
        warnings: warnings,
        stats: {
          ingredientCount: ingredients.length,
          recipeCount: recipes.length,
          checkedRefs: checkedRefs
        }
      };
    }
  };

  global.PantryPal.XMLLoader = XMLLoader;
})(window);
