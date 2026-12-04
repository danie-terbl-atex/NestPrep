abstract interface class PerchDirectory {
  Future<String> claimPairing({
    required String householdId,
    required String code,
    required String memberId,
    required String name,
  });
}
