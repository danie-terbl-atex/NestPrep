import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../design/nest_kit.dart';
import '../../../shared/async/async_state.dart';
import '../../../shared/copy/app_copy.dart';
import '../model/recipe.dart';
import '../model/recipe_shelf.dart';
import '../state/recipe_catalogue_controller.dart';
import 'own_recipe_list_row.dart';
import 'recipe_card.dart';

class OurRecipesScreen extends StatelessWidget {
  const OurRecipesScreen({
    required this.onOpen,
    required this.onBack,
    this.addEntry,
    super.key,
  });

  final RecipeOpened onOpen;
  final VoidCallback onBack;
  final Widget? addEntry;

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<RecipeCatalogueController>();
    final ownFailure = controller.ownFailure;
    return NestScaffold(
      leading: NestIconButton(
        icon: LucideIcons.arrowLeft,
        label: AppCopy.back,
        variant: NestIconButtonVariant.plain,
        onPressed: onBack,
      ),
      title: RecipeCopy.shelf(RecipeShelfKind.ours),
      trailing: [?addEntry],
      body: switch (controller.catalogue) {
        AsyncLoading() => const NestSkeleton.rows(count: 6),
        AsyncFailure(:final failure) => NestErrorView(
          message: AppCopy.failure(failure),
          retryLabel: AppCopy.retry,
          onRetry: controller.retry,
        ),
        AsyncData(:final value) when value.own.isEmpty && ownFailure == null =>
          const NestEmptyView(
            icon: LucideIcons.cookingPot,
            title: RecipeCopy.oursEmptyTitle,
            message: RecipeCopy.oursEmptyMessage,
          ),
        AsyncData(:final value) => _OurRecipeList(
          recipes: value.own,
          isUnreadable: ownFailure != null,
          onRetry: controller.retryOwnRecipes,
          onOpen: onOpen,
        ),
      },
    );
  }
}

class _OurRecipeList extends StatelessWidget {
  const _OurRecipeList({
    required this.recipes,
    required this.isUnreadable,
    required this.onRetry,
    required this.onOpen,
  });

  final List<Recipe> recipes;
  final bool isUnreadable;
  final VoidCallback onRetry;
  final RecipeOpened onOpen;

  @override
  Widget build(BuildContext context) {
    return CustomScrollView(
      slivers: [
        if (isUnreadable)
          SliverPadding(
            padding: const EdgeInsets.only(bottom: NestSpace.lg),
            sliver: SliverToBoxAdapter(
              child: NestBanner(
                message: OwnRecipeCopy.unreadable,
                tone: NestBannerTone.warning,
                actionLabel: AppCopy.retry,
                onAction: onRetry,
              ),
            ),
          ),
        SliverList.separated(
          itemCount: recipes.length,
          separatorBuilder: (_, _) => const SizedBox(height: NestSpace.xs),
          itemBuilder: (context, index) => OwnRecipeListRow(
            key: ValueKey(recipes[index].id),
            recipe: recipes[index],
            onOpen: onOpen,
          ),
        ),
        SliverToBoxAdapter(
          child: SizedBox(
            height: MediaQuery.paddingOf(context).bottom + NestSpace.huge,
          ),
        ),
      ],
    );
  }
}
