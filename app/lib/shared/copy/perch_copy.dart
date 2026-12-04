import '../failure/app_failure.dart';

abstract final class PerchCopy {
  static const title = 'Perch';
  static const openFromHouseholdBody = 'A child’s own clock by the bed';

  // ---- the Perches ----
  static const intro =
      'Each Perch belongs to one child: their routines, jobs and stars by '
      'day, and their clock and night light by night. Tap one to change its '
      'name or bedtimes.';
  static const emptyTitle = 'No Perch yet';
  static const emptyBody =
      'Switch on the Perch by your child’s bed and it shows a code. Scan it '
      'here and choose whose it is.';
  static const link = 'Link a Perch';
  static const childGone = 'Not linked to anyone in the household';
  static String sleepSummary(String lightsOut, String wake) =>
      'Lights out $lightsOut · Awake $wake';
  static String seen(String ago) => 'Seen ${ago.toLowerCase()}';
  static String lastSeen(String moment) => 'Last seen $moment';
  static const waitingToHear = 'Waiting to hear from it';
  static const notHeardSinceLinked = 'Not heard from since it was linked';

  // ---- linking one: the code ----
  static const scanBody = 'Point your camera at the code on the Perch.';
  static const typeInstead = 'Type the code instead';
  static const scanInstead = 'Scan the code instead';
  static const typeBody = 'Type the six letters under the code on the Perch.';
  static const codeFieldLabel = 'The Perch’s six-letter code';
  static const next = 'Next';
  static const notAPerchCode =
      'That isn’t a Perch code. Scan the one on the Perch’s screen.';
  static String codeFound(String code) => 'Perch $code';
  static const differentCode = 'Use a different code';
  static const linkNeedsFamily =
      'A parent in your household links a Perch. Ask one to scan the code on '
      'the Perch.';

  // ---- linking one: whose it is ----
  static const whoseTitle = 'Whose Perch is it?';
  static const noChildren =
      'A Perch belongs to a child, and there isn’t one in your household yet. '
      'Add your child under People first.';
  static String replaces(String child, String perch) =>
      '$child already has $perch. Linking this one unlinks that one, because '
      'each child has one Perch.';
  static const oneEach =
      'Each child has one Perch. Linking a second for the same child unlinks '
      'the first.';
  static String defaultName(String firstName) => '$firstName’s Perch';
  static const linkAction = 'Link Perch';
  static const linked = 'Linked — it’ll wake up in a few seconds';
  static const done = 'Done';

  // ---- one Perch ----
  static const editTitle = 'Perch settings';
  static const sleepTitle = 'Bedtimes';
  static const sleepBody =
      'The Perch dims at wind-down, shows a moon from lights out, and a sun '
      'when it’s time to get up.';
  static const windDown = 'Wind-down';
  static const lightsOut = 'Lights out';
  static const wake = 'Time to get up';
  static const save = 'Save';
  static const unlink = 'Unlink Perch';
  static const unlinkConfirm = 'Unlink this Perch?';
  static String unlinkBody(String name) =>
      '$name goes back to showing a code. You can link it again any time.';
  static const keep = 'Keep it';

  static String problem(PerchProblem problem) => switch (problem) {
    PerchProblem.notFamily =>
      'Only a parent can link a Perch. Ask one to do it.',
    PerchProblem.perchOff =>
      'Perch is resting for now. Try again a little later.',
    PerchProblem.perchCodeNotFound =>
      'That code didn’t match a Perch. Check the letters and try again.',
    PerchProblem.perchCodeExpired =>
      'That code has run out. The Perch shows a fresh one in a moment.',
    PerchProblem.notAChild =>
      'A Perch belongs to a child. Choose one of your children.',
    PerchProblem.tooManyAttempts =>
      'That’s a lot of codes in a row. Wait a few minutes and try again.',
  };
}
