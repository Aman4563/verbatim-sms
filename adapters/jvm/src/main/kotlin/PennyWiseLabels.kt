// SPDX-License-Identifier: AGPL-3.0-only
package verbatimsms

/**
 * Where a message names nobody, many of PennyWise's parsers put a label of their own in the field for the name,
 * such as "ATM Withdrawal". It says how money moved, not who was paid.
 */
private val LABELS = """
    ATM
    ATM Withdrawal
    ATM Transaction
    ATM Cash Withdrawal
    ATM Recovery Charge
    PNB ATM Withdrawal
    Cash Withdrawal
    Cash Deposit
    UPI
    UPI Credit
    UPI Payment
    UPI Transfer
    UPI Transaction
    IMPS
    IMPS Credit
    IMPS Debit
    IMPS Transfer
    NEFT
    NEFT Credit
    NEFT Transfer
    RTGS
    RTGS Credit
    RTGS Transfer
    Transfer
    Account Transfer
    Bank Transfer
    Internal Transfer
    Mobile Transfer
    Mobile Banking Transfer
    Debit Card Transaction
    Canara Bank Debit
    AutoPay Subscription
    Standing Instruction
    E-Mandate Declined
    Balance Inquiry
    Online Payment
    BBPS Payment
    Cheque Credit
    Cheque Debit
    Debit
    Debit Transaction
    Dividend
    Loan Recovery
    Refund
    Refund initiated
    Individual
    Unknown
    Interest
    Interest Credit
    Salary
    Airtel Payments Bank Transaction
    Slice Credit
    Money Transfer
    LazyPay Repayment
""".trimIndent().lines().mapTo(HashSet()) { it.lowercase() }

private val LONGER_LABELS = listOf(
    // For Union Bank. Only written like this, because its own samples have shops called "MERCHANT".
    Regex("""Merchant"""),
    Regex("""ATM (?:at|-) .+"""),
    Regex("""YONO Cash ATM - .+"""),
    Regex("""Cash Deposit - ATM .+"""),
    Regex("""UPI Transfer (?:to|from) (?:A/C )?X+\d+"""),
    Regex("""IMPS Transfer - Mobile .+"""),
    Regex("""Card [X*]*\d+"""),
)

/** The rail that two parsers write before a name or a payment ID: "UPI - NAME". */
private val RAIL = Regex("""^(?:UPI|NEFT) - (?=\S)""")

/** What only the parser for Indian Overseas Bank writes: "UPI - NAME (payment ID)". Either would do, but not both. */
private val NAME_AND_ID = Regex("""^UPI - (.+) \(\S+[@]\S+\)$""")

/** The name, or null and the label that stands in its place. */
fun nameOf(merchant: String?): Pair<String?, String?> {
    val name = merchant?.trim().orEmpty()
    return when {
        name.isEmpty() -> null to null
        name.lowercase() in LABELS || LONGER_LABELS.any { it.matches(name) } -> null to name
        else -> (NAME_AND_ID.find(name)?.groupValues?.get(1) ?: name.replace(RAIL, "")) to null
    }
}
