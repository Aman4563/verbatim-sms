// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Reads one JSON object per line, {"id", "text", "sender", "receivedOn"}, and writes one per line in the same
 * order: {"id", "tool", "reading"} or {"id", "tool", "error"}. The sender may be null, and the date left out.
 *
 *     runner [--banks | --faults | --fresh] TOOL
 *
 * --banks tells which banks the tool knows each sender for, instead of reading.
 * --fresh starts the tool anew for every message, and --faults lets a message break it. Both are for tests.
 *
 * The tool runs in a process of its own, the worker, because nothing else can stop a pattern that never ends.
 */
package verbatimsms

import java.io.BufferedReader
import java.io.PrintStream
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.system.exitProcess
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

private const val LIMIT_MS = 2_000L
private const val START_MS = 30_000L
private const val READY = "ready"

fun main(args: Array<String>) {
    val output = PrintStream(System.out, false, Charsets.UTF_8)
    // A tool may print what it likes. It must not get between the answers, nor into a log.
    System.setOut(PrintStream(PrintStream.nullOutputStream()))
    if (args.firstOrNull() == "--worker") return work(args.drop(1), output)

    val tool = args.last()
    val options = args.dropLast(1)
    val runner = Runner(args.toList())
    runner.start()
    System.err.println(READY)
    for (line in System.`in`.bufferedReader(Charsets.UTF_8).lineSequence()) {
        if (line.isBlank()) continue
        val id = Json.parseToJsonElement(line).jsonObject.getValue("id")
        val answer = runner.read(line)
        output.println(JsonObject(mapOf("id" to id, "tool" to JsonPrimitive(tool)) + answer))
        output.flush()
        if ("--fresh" in options) runner.stop()
    }
    runner.stop()
}

/** Keeps one worker for all messages, and replaces it whenever something goes wrong. */
private class Runner(private val args: List<String>) {
    private var worker: Worker? = null

    fun start(): Worker = Worker(args).also {
        worker = it
        if (it.next(START_MS) != READY) {
            System.err.println("the tool couldn't be loaded")
            exitProcess(3)
        }
    }

    fun stop() {
        worker?.stop()
        worker = null
    }

    fun read(line: String): JsonObject {
        val current = worker?.takeIf { it.alive } ?: start()
        val used = current.used
        val answer = current.ask(line)
        if ("error" !in answer) return answer
        // Whatever went wrong may have left something behind, so nothing reads with this worker again. And an
        // earlier message may be the cause, so a used worker is no proof against this one.
        stop()
        return if (used) read(line) else answer
    }
}

private class Worker(args: List<String>) {
    private val process = ProcessBuilder(
        listOf("java", "-XX:-UsePerfData", "-XX:+UseSerialGC", "-Xmx1g", "-XX:+ExitOnOutOfMemoryError") +
            listOf("-cp", System.getProperty("java.class.path"), "verbatimsms.RunnerKt", "--worker") + args,
    ).redirectError(ProcessBuilder.Redirect.DISCARD).start()

    /** Lines of the worker. An empty one means that it has ended. */
    private val lines = LinkedBlockingQueue<String>()
    private val input = process.outputStream.bufferedWriter(Charsets.UTF_8)
    val alive get() = process.isAlive
    var used = false
        private set

    init {
        thread(isDaemon = true) {
            runCatching { process.inputStream.bufferedReader(Charsets.UTF_8).forEachLine(lines::add) }
            lines.add("")
        }
    }

    /** Null if nothing comes in time. */
    fun next(limitMs: Long): String? = lines.poll(limitMs, TimeUnit.MILLISECONDS)

    fun ask(line: String): JsonObject {
        used = true
        runCatching {
            input.write(line)
            input.newLine()
            input.flush()
        }
        return when (val answer = next(LIMIT_MS)) {
            null -> failure("gave no answer in ${LIMIT_MS / 1000} seconds")
            // Java itself prints a line that is no answer when it runs out of memory, and then ends.
            else -> if (answer.startsWith("{")) Json.parseToJsonElement(answer).jsonObject else failure("crashed")
        }
    }

    fun stop() {
        process.destroyForcibly().waitFor()
    }
}

private fun failure(reason: String) = JsonObject(mapOf("error" to JsonPrimitive(reason)))

/** The tool itself. It says when it is loaded, because loading isn't part of the time for a message. */
private fun work(args: List<String>, output: PrintStream) {
    val real = reader(args.last())
    val reader = if ("--faults" in args) Faults(real) else real
    val answer: (JsonObject) -> JsonObject = if ("--banks" in args) {
        { message ->
            val banks = reader.banksOf(message.text("sender").orEmpty())
            buildJsonObject { putJsonArray("banks") { banks.forEach { add(it) } } }
        }
    } else {
        { message -> read(reader, message) }
    }
    WARM_UP.forEach { (sender, text) -> runCatching { reader.read(text, sender, 0) } }
    output.println(READY)
    output.flush()
    val input: BufferedReader = System.`in`.bufferedReader(Charsets.UTF_8)
    for (line in input.lineSequence()) {
        val result = try {
            answer(Json.parseToJsonElement(line).jsonObject)
        } catch (problem: Throwable) {
            // Only the kind. A message of an error may quote the text.
            failure("threw ${problem.javaClass.simpleName}")
        }
        output.println(result)
        output.flush()
    }
}

private fun read(reader: Reader, message: JsonObject): JsonObject {
    val day = message.text("receivedOn")?.let(LocalDate::parse) ?: LocalDate.EPOCH
    val receivedAt = day.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli()
    // PennyWise's app also takes a blank sender for none.
    val sender = message.text("sender")?.takeIf { it.isNotBlank() }
    val found = reader.read(message.text("text").orEmpty(), sender, receivedAt)
    return buildJsonObject {
        put(
            "reading",
            buildJsonObject {
                put("direction", found.direction)
                put("amount", found.amount.orJsonNull())
                put("accountTail", found.accountTail.orJsonNull())
                put("counterparty", found.counterparty.orJsonNull())
                if (found.note != null) put("note", found.note)
            },
        )
    }
}

private fun JsonObject.text(name: String): String? = this[name]?.jsonPrimitive?.contentOrNull

private fun String?.orJsonNull(): JsonElement = if (this == null) JsonNull else JsonPrimitive(this)

/** Small messages of ours, so that the code is loaded before the time for a message counts. */
private val WARM_UP = listOf(
    "VM-HDFCBK-T" to "Rs.250.00 debited from A/c XX1234 on 12-07-26 to ASHA STORES. Ref 600000000001",
    null to "Rs.90.00 credited to your A/c XX1234 on 12-07-26 from ASHA STORES. Avl Bal Rs.700.00",
)
