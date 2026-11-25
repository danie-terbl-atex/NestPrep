import 'package:flutter/widgets.dart';
import 'package:go_router/go_router.dart';

/// [router] as the app's router configuration, with the system back button
/// made safe while a shell shows something in place of its navigator — the
/// household loading, a redirect's frame, or the over-limit screen.
///
/// go_router answers back by asking every shell on the current route for its
/// navigator, and null-checks each one (go_router 18.1.4 still does). Here the
/// navigators that are built answer instead, the deepest first, and when none
/// has anything to go back to the phone leaves the app as it would anyway.
RouterConfig<RouteMatchList> withShellSafeBack(GoRouter router) => RouterConfig(
  routeInformationProvider: router.routeInformationProvider,
  routeInformationParser: router.routeInformationParser,
  routerDelegate: _ShellSafeBackDelegate(router.routerDelegate),
  backButtonDispatcher: router.backButtonDispatcher,
);

final class _ShellSafeBackDelegate extends RouterDelegate<RouteMatchList> {
  _ShellSafeBackDelegate(this._delegate);

  final GoRouterDelegate _delegate;

  @override
  Future<bool> popRoute() async {
    final built = <NavigatorState>[?_delegate.navigatorKey.currentState];
    var match = _delegate.currentConfiguration.matches.lastOrNull;
    while (match is ShellRouteMatch) {
      final navigator = match.navigatorKey.currentState;
      if (navigator == null) {
        for (final deepest in built.reversed) {
          if (await deepest.maybePop()) return true;
        }
        return false;
      }
      built.add(navigator);
      match = match.matches.last;
    }
    return _delegate.popRoute();
  }

  @override
  Widget build(BuildContext context) => _delegate.build(context);

  @override
  RouteMatchList get currentConfiguration => _delegate.currentConfiguration;

  @override
  Future<void> setNewRoutePath(RouteMatchList configuration) =>
      _delegate.setNewRoutePath(configuration);

  @override
  Future<void> setInitialRoutePath(RouteMatchList configuration) =>
      _delegate.setInitialRoutePath(configuration);

  @override
  Future<void> setRestoredRoutePath(RouteMatchList configuration) =>
      _delegate.setRestoredRoutePath(configuration);

  @override
  void addListener(VoidCallback listener) => _delegate.addListener(listener);

  @override
  void removeListener(VoidCallback listener) =>
      _delegate.removeListener(listener);
}
