# PantryPal — What's in My Fridge?

**Version 2:** 74 recipes, 113 ingredients, a simpler layout, and ingredient lists you can see before you open a recipe.

A polished, frontend-only Recipe Finder web app built with **HTML, CSS, vanilla JavaScript, and XML** — no frameworks, no libraries, no backend, and no build tools.

## What's New in v2
- **74 recipes** (was 42): added South Indian, biryanis, curries, fish and chicken dishes, soups, snacks, drinks and desserts, all with realistic quantities and timings.
- **Realistic details:** each ingredient has a prep note ("finely chopped", "cubed"), each dish has its own emoji, and longer dishes like biryani (up to 90 min) are supported.
- **See the ingredients first:** every recipe card shows a "You need" list (green = you have it), and the recipe view has a summary, per-serving quantities, and a **Copy ingredient list** button.
- **Easier to use:** a 3-step guide for first-time users, **Can cook now** / **Missing 1-2 items** tabs, simpler filters (advanced ones sit under "More filters"), two new presets, and search by dish *or* ingredient.

## How to Run

### Option 1: Direct Open (`file://`)
Simply double-click `index.html` to open it in any modern browser. When `fetch()` is blocked by browser `file://` security rules, PantryPal automatically loads the exact same XML strings from `js/fallback-data.js` and parses them with `DOMParser`.

### Option 2: Local Static Server (Recommended for live XML editing)
Serve the folder with any static file server (e.g. `npx serve .` or VS Code Live Server) so `fetch('data/recipes.xml')` and `fetch('data/ingredients.xml')` load directly from disk.

## Project Structure

```text
pantrypal/
├── index.html              # Semantic app shell, views, modals, cooking mode
├── css/
│   └── style.css           # Responsive design system, dark mode, animations
├── js/
│   ├── fallback-data.js    # Embedded XML mirror for file:// fallback
│   ├── storage.js          # localStorage persistence (pantry, favorites, list, planner)
│   ├── xmlLoader.js        # fetch + DOMParser + XML reference validator
│   ├── matcher.js          # Matching, ranking, quantity scaling & unit conversion
│   ├── ui.js               # Card rendering, SVG progress rings, Canvas chart, XMLSerializer
│   └── app.js              # Main controller, routing, events, cooking mode timer
└── data/
    ├── ingredients.xml     # 113 master ingredients with categories, emoji & substitutes
    └── recipes.xml         # 74 complete recipes across Indian, Italian, Indo-Chinese, Middle Eastern & more
```

## XML Schema Documentation

### `data/ingredients.xml`
```xml
<ingredients>
  <ingredient id="butter" name="Butter" category="dairy" emoji="🧈">
    <substitute ref="ghee" />
    <substitute ref="olive-oil" />
  </ingredient>
  <ingredient id="salt" name="Salt" category="pantry" emoji="🧂" staple="true" />
</ingredients>
```
- `id`: Unique kebab-case identifier referenced by recipes and substitutes.
- `category`: `vegetables`, `dairy`, `grains`, `proteins`, `spices`, `pantry`, `fruits`.
- `staple="true"`: Optional flag for always-assumed staples (`salt`, `water`) ignored during match percentage calculation.
- `<substitute ref="..." />`: Valid alternative ingredient IDs.

### `data/recipes.xml`
```xml
<recipes>
  <recipe id="paneer-butter-masala">
    <name>Paneer Butter Masala</name>
    <emoji>🍛</emoji>             <!-- shown on the recipe card -->
    <cuisine>Indian</cuisine>
    <category>dinner</category> <!-- breakfast | lunch | dinner | snack | dessert -->
    <diet>veg</diet>            <!-- veg | non-veg | vegan | jain-friendly -->
    <difficulty>medium</difficulty>
    <prepTime>15</prepTime>
    <cookTime>25</cookTime>
    <baseServings>4</baseServings>
    <calories>420</calories>
    <tags>north-indian,creamy</tags>
    <description>...</description>
    <ingredients>
      <ingredient ref="paneer" note="cubed" amount="250" unit="g" optional="false" />
    </ingredients>
    <steps>
      <step order="1" timer="6">...</step>
    </steps>
    <tips>...</tips>
    <nutrition protein="16" carbs="18" fat="32" />
  </recipe>
</recipes>
```

## Built-in Data Validator
Press **`V`** anywhere in the app (outside text inputs) or click **Validate XML** in the footer to run a live cross-reference check verifying every `<ingredient ref="...">` and `<substitute ref="...">` exists in `ingredients.xml`.

## Adding Your Own Recipe
1. Add any new ingredient to `data/ingredients.xml` (unique `id`, a `category`, an `emoji`).
2. Copy a `<recipe>` block in `data/recipes.xml` and edit it. Every `ref` must match an ingredient `id`.
3. Mirror both XML files into `js/fallback-data.js` (only needed for double-click `file://` use), or run it from a local server.
4. Press **V** in the app to confirm the validator reports no errors.
