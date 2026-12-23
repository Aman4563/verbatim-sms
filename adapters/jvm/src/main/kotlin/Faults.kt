// SPDX-License-Identifier: AGPL-3.0-only
package verbatimsms

import kotlin.concurrent.thread

/** A real tool that goes wrong when a message says so. For the tests of the runner only. */
class Faults(private val tool: Reader) : Reader by tool {
    private var poisoned = false

    override fun read(text: String, sender: String?, receivedAt: Long): Reading {
        if (poisoned) error("an earlier message broke it")
        when (text.substringAfter("fault:", "")) {
            "throw" -> error("no: $text")
            "hang" -> while (true) Thread.onSpinWait()
            "exit" -> Runtime.getRuntime().halt(1)
            "stack" -> deeper(0)
            "memory" -> generateSequence { LongArray(1 shl 24) }.toList()
            "print" -> println("""{"id":"x"}""")
            "later" -> thread(isDaemon = true) {
                Thread.sleep(20)
                Runtime.getRuntime().halt(1)
            }
            "poison" -> poisoned = true
        }
        return tool.read(text, sender, receivedAt)
    }

    private fun deeper(depth: Int): Int = 1 + deeper(depth + 1)
}
