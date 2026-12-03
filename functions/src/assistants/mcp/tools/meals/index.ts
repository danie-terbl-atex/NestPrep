import { listed, type ListedTool } from '../../tool';
import { addRecipePhoto } from './add_recipe_photo';
import { addRecipeToGroceryList } from './add_recipe_to_grocery_list';
import { clearMealSlot } from './clear_meal_slot';
import { deleteRecipe } from './delete_recipe';
import { getMealPlan } from './get_meal_plan';
import { getRecipe } from './get_recipe';
import { listMeals } from './list_meals';
import { planMeal } from './plan_meal';
import { saveRecipe } from './save_recipe';
import { searchRecipes } from './search_recipes';

/** Recipes and the meal plan (assistants ADR-0007), in the spec's order. */
export const MEAL_TOOLS: readonly ListedTool[] = [
  listed(searchRecipes),
  listed(getRecipe),
  listed(saveRecipe),
  listed(addRecipePhoto),
  listed(deleteRecipe),
  listed(listMeals),
  listed(getMealPlan),
  listed(planMeal),
  listed(clearMealSlot),
  listed(addRecipeToGroceryList),
];
