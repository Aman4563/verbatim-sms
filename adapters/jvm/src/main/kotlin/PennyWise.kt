// SPDX-License-Identifier: AGPL-3.0-only
package verbatimsms

import com.pennywiseai.parser.core.GenericTransactionExtractor
import com.pennywiseai.parser.core.ParsedTransaction
import com.pennywiseai.parser.core.TransactionType
import com.pennywiseai.parser.core.bank.BankParser
import com.pennywiseai.parser.core.bank.BankParserFactory

/**
 * PennyWise's parser-core, called as its author's apps call it.
 *
 * With [guessBank] off, a message without a sender goes straight to the general rules, as text that is shared
 * with the Android app does. That is only here to compare the two.
 */
class PennyWise(private val guessBank: Boolean = true) : Reader {
    override fun banksOf(sender: String) = BankParserFactory.getParsers(sender).map { it.getBankName() }

    override fun read(text: String, sender: String?, receivedAt: Long): Reading {
        if (sender != null) {
            // The app's scan of the inbox drops promotional senders. It drops "-G" too, but parser-core's own
            // samples read messages from such senders.
            if (sender.uppercase().endsWith("-P")) return NOTHING
            return toReading(BankParserFactory.parse(text, sender, receivedAt))
        }
        val attempt = if (guessBank) parseBankSms(null, text, receivedAt) else BankParseAttempt.NoParser
        if (attempt is BankParseAttempt.Parsed) return toReading(attempt.sms)
        val bank = (attempt as? BankParseAttempt.NoTransaction)?.bankName.orEmpty()
        val general = GenericTransactionExtractor.extract(bank, text)?.transaction
        return toReading(general, GENERAL_RULES)
    }

    private fun toReading(found: ParsedTransaction?, source: String? = null): Reading {
        val direction = found?.let(::directionOf) ?: return NOTHING
        val (name, label) = nameOf(found.merchant)
        val notes = listOfNotNull(
            source,
            label?.let { "its label \"$it\" isn't a name" },
            // Every amount of the benchmark is in rupees, so the number is what counts.
            found.currency.takeIf { it != "INR" }?.let { "it took the currency for $it" },
        )
        return Reading(
            direction = direction,
            amount = found.amount.toRupees(),
            accountTail = found.accountLast4,
            counterparty = name,
            note = notes.joinToString("; ").ifEmpty { null },
        )
    }

    private fun directionOf(found: ParsedTransaction): String? = when (found.type) {
        TransactionType.INCOME -> "credit"
        // CREDIT is a purchase with a credit card. The app counts it, like an investment, as money spent.
        TransactionType.EXPENSE, TransactionType.CREDIT, TransactionType.INVESTMENT -> "debit"
        // Between the user's own accounts. One that a card receives is a paid card bill, and the others are
        // told from the side that pays.
        TransactionType.TRANSFER -> if (found.isFromCard) "credit" else "debit"
        TransactionType.BALANCE_UPDATE -> null
    }

    private companion object {
        const val GENERAL_RULES = "read with its general rules, which the app only offers as a suggestion"
    }
}

/** What the guessing code of the app gives. It is copied in during the build and needs these two names. */
internal sealed interface BankParseAttempt {
    class Parsed(val sms: ParsedTransaction) : BankParseAttempt

    class NoTransaction(val bankName: String) : BankParseAttempt

    data object NoParser : BankParseAttempt
}

@Suppress("UNUSED_PARAMETER")
internal fun toParsedBankSms(parser: BankParser, parsed: ParsedTransaction, body: String, receivedAt: Long) = parsed
