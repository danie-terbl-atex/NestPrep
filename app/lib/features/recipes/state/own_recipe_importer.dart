import 'dart:typed_data';

import '../../../shared/failure/app_failure.dart';
import '../../../shared/log/best_effort.dart';
import '../data/own_recipe_photo_store.dart';
import '../data/own_recipe_repository.dart';
import '../model/own_recipe_ids.dart';
import '../model/own_recipe_photo_paths.dart';
import '../model/recipe_draft.dart';
import '../model/recipe_form.dart';

/// Saves a drafted recipe as it is, for an import of several where nobody
/// reviews each one (recipes ADR-0009). The same form, paths and call as the
/// builder, so what lands is what the builder would have saved.
final class OwnRecipeImporter {
  OwnRecipeImporter({
    required this._ownRecipes,
    required this._photoStore,
    required this.householdId,
    required this.viewerUid,
  });

  final OwnRecipeRepository _ownRecipes;
  final OwnRecipePhotoStore _photoStore;
  final String householdId;
  final String viewerUid;
  final _stored = <String>{};

  /// Kept until a save is settled, so a retry sends the same photo ids.
  final _forms = <String, RecipeForm>{};

  /// A missing serving count takes the builder's default; null when the
  /// recipe has no ingredients or no method, which only a person can add.
  static RecipeForm? savableForm(RecipeDraft draft) {
    final read = RecipeForm.fromDraft(draft);
    final form = read.servings.isEmpty
        ? read.copyWith(servings: '${RecipeForm.defaultServings}')
        : read;
    return form.problems.isEmpty ? form : null;
  }

  /// False when it needs finishing in the builder.
  Future<bool> save(RecipeDraft draft) async {
    final recipeId = draft.recipeId ?? OwnRecipeIds.newRecipeId();
    final form = _forms[recipeId] ?? savableForm(draft);
    if (form == null) return false;
    _forms[recipeId] = form;
    try {
      for (final photo in form.photos.whereType<NewRecipeFormPhoto>()) {
        await _upload(
          OwnRecipePhotoPaths.card(householdId, recipeId, photo.photoId),
          photo.cuts.card.bytes,
        );
        await _upload(
          OwnRecipePhotoPaths.hero(householdId, recipeId, photo.photoId),
          photo.cuts.hero.bytes,
        );
      }
      await _ownRecipes.save(
        householdId: householdId,
        recipeId: recipeId,
        recipe: form.toSave(),
      );
      _forms.remove(recipeId);
      return true;
    } on UnavailableFailure {
      rethrow;
    } on UnknownFailure {
      rethrow;
    } on AppFailure catch (failure) {
      _forms.remove(recipeId);
      await _remove(recipeId);
      if (failure case OwnRecipeFailure(
        problem: OwnRecipeProblem.alreadySaved,
      )) {
        return true;
      }
      rethrow;
    }
  }

  Future<void> _upload(String path, Uint8List bytes) async {
    if (_stored.contains(path)) return;
    await _photoStore.upload(path: path, uploaderUid: viewerUid, bytes: bytes);
    _stored.add(path);
  }

  Future<void> _remove(String recipeId) async {
    final folder = '${OwnRecipePhotoPaths.folder(householdId, recipeId)}/';
    for (final path
        in _stored.where((path) => path.startsWith(folder)).toList()) {
      final error = await bestEffort(
        'remove orphaned recipe photo',
        code: 'orphan-photo',
        run: () => _photoStore.remove(path),
      );
      if (error == null) _stored.remove(path);
    }
  }
}
