// SPDX-License-Identifier: AGPL-3.0-only
package verbatimsms

import io.github.txnparse.Confidence
import io.github.txnparse.ParseResult
import io.github.txnparse.RuleLoader
import io.github.txnparse.TransactionParser
import io.github.txnparse.TransactionType
import java.math.BigDecimal

/** txnparse with its default options, as its readme shows. */
class TxnParse : Reader {
    private val parser = TransactionParser.withBundledRules()

    /** Its readme: a sender matches if it contains one of the names in a rule file. */
    override fun banksOf(sender: String) = RuleLoader.bundledRules()
        .filter { rule -> rule.senders.any { sender.uppercase().contains(it) } }
        .map { it.name }

    override fun read(text: String, sender: String?, receivedAt: Long): Reading {
        val found = (parser.parse(body = text, sender = sender) as? ParseResult.Parsed)?.transaction ?: return NOTHING
        return Reading(
            direction = if (found.type == TransactionType.DEBIT) "debit" else "credit",
            amount = found.amount.toRupees(),
            accountTail = found.accountTail,
            counterparty = found.merchant,
            note = if (found.confidence == Confidence.LOW) "read with its general rules" else null,
        )
    }
}

/** Without zeros at the end and without an exponent. */
fun BigDecimal.toRupees(): String = (if (signum() == 0) BigDecimal.ZERO else stripTrailingZeros()).toPlainString()
