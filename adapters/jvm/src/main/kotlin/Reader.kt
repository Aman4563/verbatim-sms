// SPDX-License-Identifier: AGPL-3.0-only
package verbatimsms

/** What a tool made of a message, in the four fields of the benchmark. */
data class Reading(
    /** "debit", "credit" or "none". */
    val direction: String,
    /** In rupees, as plain text, so that nothing is lost. */
    val amount: String? = null,
    val accountTail: String? = null,
    val counterparty: String? = null,
    val note: String? = null,
)

val NOTHING = Reading("none")

interface Reader {
    fun read(text: String, sender: String?, receivedAt: Long): Reading

    /** The banks whose rules the tool uses for this sender. */
    fun banksOf(sender: String): List<String>
}

/** Created only in the worker, one per run. */
fun reader(tool: String): Reader = when (tool) {
    "pennywise" -> PennyWise()
    "pennywise-shared-text" -> PennyWise(guessBank = false)
    "txnparse" -> TxnParse()
    else -> error("no tool is called \"$tool\"")
}
