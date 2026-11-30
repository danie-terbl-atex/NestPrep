import 'package:cloud_functions/cloud_functions.dart';

import '../../../app/app_version.dart';
import '../../../shared/failure/app_failure.dart';
import '../../../shared/log/app_log.dart';
import '../model/own_recipe_ids.dart';
import '../model/own_recipe_save.dart';
import 'own_recipe_failure_mapper.dart';
import 'own_recipe_repository.dart';

final class CallableOwnRecipeRepository implements OwnRecipeRepository {
  const CallableOwnRecipeRepository(this._functions);

  final FirebaseFunctions _functions;

  static Map<String, Object?> wireOf({
    required String householdId,
    required String recipeId,
    required OwnRecipeSave recipe,
    required String attemptId,
  }) => {
    'householdId': householdId,
    'recipeId': recipeId,
    'attemptId': attemptId,
    'appVersion': '${AppVersion.name}+${AppVersion.build}',
    'name': recipe.name,
    'summary': recipe.summary,
    'notes': recipe.notes,
    'contexts': [for (final context in recipe.placement.keys) context.name],
    'placement': {
      for (final MapEntry(key: context, value: course)
          in recipe.placement.entries)
        context.name: course.name,
    },
    'ingredients': [
      for (final line in recipe.ingredients)
        {
          'name': line.name,
          'quantity': line.quantity,
          'unit': line.unit,
          'note': line.note,
          'group': line.group,
        },
    ],
    'steps': recipe.steps,
    'servings': recipe.servings,
    'prepMinutes': recipe.prepMinutes,
    'cookMinutes': recipe.cookMinutes,
    'origin': recipe.origin.name,
    'sourceUrl': recipe.sourceUrl,
    'sourceName': recipe.sourceName,
    'alsoContains': [for (final allergen in recipe.alsoContains) allergen.name],
    'photo': switch (recipe.photo) {
      final photo? => _photoWire(photo),
      null => null,
    },
    'gallery': [for (final photo in recipe.gallery) _photoWire(photo)],
  };

  static Map<String, Object?> _photoWire(OwnRecipePhotoRef photo) => {
    'photoId': photo.photoId,
    'credit': photo.credit,
    'sourceUrl': photo.sourceUrl,
  };

  @override
  Future<void> save({
    required String householdId,
    required String recipeId,
    required OwnRecipeSave recipe,
  }) {
    final attemptId = OwnRecipeIds.newAttemptId();
    return _call(
      'saveHouseholdRecipe',
      wireOf(
        householdId: householdId,
        recipeId: recipeId,
        recipe: recipe,
        attemptId: attemptId,
      ),
      trail:
          'recipe save $recipeId attempt $attemptId '
          'origin ${recipe.origin.name}',
    );
  }

  @override
  Future<void> delete({
    required String householdId,
    required String recipeId,
  }) => _call('deleteHouseholdRecipe', {
    'householdId': householdId,
    'recipeId': recipeId,
  }, trail: 'recipe delete $recipeId');

  Future<void> _call(
    String name,
    Map<String, Object?> input, {
    required String trail,
  }) async {
    AppLog.step('$trail: sent');
    try {
      await _functions.httpsCallable(name).call<Object?>(input);
      AppLog.step('$trail: done');
    } on FirebaseFunctionsException catch (error) {
      final failure = failureFromOwnRecipeCallable(error);
      AppLog.step('$trail: ${error.code}');
      if (failure is UnavailableFailure || failure is UnknownFailure) {
        AppLog.unexpected(trail, code: error.code, error: error);
      }
      throw failure;
    }
  }
}
