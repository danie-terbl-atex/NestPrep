import 'package:flutter/material.dart';

import '../../../design/nest_kit.dart';
import '../../../shared/copy/app_copy.dart';
import '../model/recipe.dart';
import 'recipe_card.dart';
import 'recipe_meta_line.dart';
import 'recipe_picture.dart';

class OwnRecipeListRow extends StatelessWidget {
  const OwnRecipeListRow({
    required this.recipe,
    required this.onOpen,
    super.key,
  });

  static const place = 'ours-list';

  final Recipe recipe;
  final RecipeOpened onOpen;

  @override
  Widget build(BuildContext context) {
    final nest = NestTheme.of(context);
    final heroTag = RecipeCard.heroTagFor(place, recipe.id);
    void open() => onOpen(recipe, heroTag);
    return Semantics(
      button: true,
      label: RecipeCopy.cardLabel(
        name: recipe.name,
        minutes: recipe.totalMinutes,
        servings: recipe.servings,
      ),
      excludeSemantics: true,
      onTap: open,
      child: NestListRow(
        title: recipe.name,
        titleStyle: nest.text.cardTitle,
        leading: SizedBox.square(
          dimension: NestSize.controlHuge,
          child: NestPhotoFrame(
            heroTag: heroTag,
            radius: NestRadius.md,
            child: RecipePicture(path: recipe.photo?.card),
          ),
        ),
        footer: RecipeMetaLine(
          minutes: recipe.totalMinutes,
          servings: recipe.servings,
        ),
        trailing: Icon(
          LucideIcons.chevronRight,
          color: nest.colors.inkTertiary,
        ),
        onTap: open,
      ),
    );
  }
}
