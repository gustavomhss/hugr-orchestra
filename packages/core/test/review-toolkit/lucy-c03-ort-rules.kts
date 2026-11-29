// Trusted fixture rule. Only the supplied ORT result is examined.
val ruleSet = ruleSet(ortResult) {
    ortResultRule("REVIEW_REQUIRED") {
        if (ortResult.labels["review"] != "accepted") {
            error("Review required", "The supplied review label must be accepted.")
        }
    }
}
ruleViolations += ruleSet.violations
