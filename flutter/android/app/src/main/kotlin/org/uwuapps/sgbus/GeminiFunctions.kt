// Ask Gemini: the app's AppFunctions (androidx.appfunctions), which Gemini and other assistants
// on Android 16 and later can call to answer from the app, without opening it. "When's the next
// 22 at Bedok Int?", "Is the East-West Line running?", "Next train at Tampines?".
//
// Each asks the site's API, as the widget, Near me and Routines do (WidgetStore.get): bus times
// live from LTA (/api/bus-arrivals), places by name (/api/places), the trains' timetable
// (/api/trains) and LTA's train service alerts (/api/service-alerts). Your favourite stops,
// as the page gave them to the widget (WidgetStore.favourites), are matched by name first.
//
// The AppFunctions compiler (KSP) makes GeminiFunctionService from this class, and
// assets/gemini_functions.xml, which says what each function does from its KDoc. Gemini only
// calls an app's functions once it's a published connected app (flutter/README.md, "Ask
// Gemini"); until then, try them with `adb shell cmd app_function`.
package org.uwuapps.sgbus

import android.content.Context
import androidx.annotation.RequiresApi
import androidx.appfunctions.AppFunctionAppUnknownException
import androidx.appfunctions.AppFunctionDeclaration
import androidx.appfunctions.AppFunctionElementNotFoundException
import androidx.appfunctions.AppFunctionInvalidArgumentException
import androidx.appfunctions.AppFunctionSerializable
import androidx.appfunctions.AppFunctionService
import androidx.appfunctions.AppFunctionServiceEntryPoint
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.URLEncoder
import java.util.Locale

/** A bus stop's next buses, live from LTA. */
@AppFunctionSerializable(isDescribedByKDoc = true)
data class StopTimings(
    /** The bus stop's five-digit code, such as "84009". */
    val code: String,
    /** The bus stop's name, such as "Bedok Int". */
    val name: String,
    /** Each bus service at the stop that has a bus coming, with its next buses. */
    val buses: List<BusTimes>,
    /** A link that opens this stop's timings in SG Bus Timings. */
    val link: String,
)

/** One bus service's next buses at a stop. */
@AppFunctionSerializable(isDescribedByKDoc = true)
data class BusTimes(
    /** The bus service's number, such as "22" or "858A". */
    val service: String,
    /** Minutes until each of its next buses, soonest first. 0 means it's arriving now. */
    val minutes: IntArray,
    /** How full its next bus is: "Seats available", "Standing available", "Limited standing", or "" when LTA doesn't say. */
    val load: String,
)

/** The next trains at an MRT or LRT station, from LTA's timetable. */
@AppFunctionSerializable(isDescribedByKDoc = true)
data class StationTrains(
    /** The station's name, such as "Tampines station". */
    val name: String,
    /** The station's codes, such as "EW2/DT32". */
    val codes: String,
    /** Each platform's next trains. */
    val platforms: List<PlatformTrains>,
    /** True when LTA's disruption feed changed some of these times. Otherwise they're the timetable's, as LTA publishes no live train times. */
    val disrupted: Boolean,
    /** A link that opens this station in SG Bus Timings. */
    val link: String,
)

/** The next trains from one platform, all going the same way. */
@AppFunctionSerializable(isDescribedByKDoc = true)
data class PlatformTrains(
    /** The line's code, such as "EW" for the East-West Line. */
    val line: String,
    /** Where the trains are going, such as "Pasir Ris". */
    val towards: String,
    /** Minutes until each of the next trains, soonest first. */
    val minutes: IntArray,
)

/** Whether the MRT and LRT lines are running normally, from LTA's train service alerts. */
@AppFunctionSerializable(isDescribedByKDoc = true)
data class TrainStatus(
    /** True when every line is running normally. */
    val normal: Boolean,
    /** Each disrupted stretch, such as "EWL towards Pasir Ris: EW21, EW22, EW23". Empty when all is normal. */
    val disruptions: List<String>,
    /** LTA's own messages about the disruptions. */
    val messages: List<String>,
    /** A link that opens Service alerts in SG Bus Timings. */
    val link: String,
)

/** One of the bus stops the user saved as a favourite in SG Bus Timings. */
@AppFunctionSerializable(isDescribedByKDoc = true)
data class FavouriteStop(
    /** The bus stop's five-digit code. */
    val code: String,
    /** The bus stop's name, or the user's own name for it. */
    val name: String,
)

@RequiresApi(36)
@AppFunctionServiceEntryPoint(serviceName = "GeminiFunctionService", appFunctionXmlFileName = "gemini_functions")
abstract class BaseGeminiFunctionService : AppFunctionService() {

    /**
     * Gets the next buses at a bus stop in Singapore, live from LTA.
     *
     * @param stop The bus stop: its name ("Bedok Int", "Opp Blk 123"), a nearby landmark, its
     *   five-digit code ("84009"), or the name of one of the user's favourite stops.
     * @param buses Only these bus services, such as ["22", "228"]. Leave it empty for every bus
     *   at the stop.
     * @return The stop and its buses, soonest first, each with minutes until its next buses.
     */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    suspend fun getBusArrivals(stop: String, buses: List<String>?): StopTimings = withContext(Dispatchers.IO) {
        val (code, name) = Gemini.findStop(this@BaseGeminiFunctionService, stop)
        Gemini.timings(code, name, buses.orEmpty())
    }

    /**
     * Gets the next MRT or LRT trains at a station in Singapore. The times are LTA's timetable,
     * changed by its disruption feed during a disruption; LTA publishes no live train times.
     *
     * @param station The station's name ("Tampines", "Dhoby Ghaut") or one of its codes ("EW2").
     * @return Each platform's next trains, with where they're going.
     */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    suspend fun getTrainTimes(station: String): StationTrains = withContext(Dispatchers.IO) {
        Gemini.trains(station)
    }

    /**
     * Gets whether Singapore's MRT and LRT lines are running normally, from LTA's train service
     * alerts, with any disruption and LTA's messages about it.
     *
     * @return Whether all lines are normal, and the disrupted stretches if not.
     */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    suspend fun getTrainServiceStatus(): TrainStatus = withContext(Dispatchers.IO) {
        Gemini.trainStatus()
    }

    /**
     * Lists the bus stops the user saved as favourites in SG Bus Timings, in their order. Use it
     * for "my stop" or "my usual bus", then get a stop's buses with getBusArrivals.
     *
     * @return The user's favourite stops. Empty when they haven't saved any.
     */
    @AppFunctionDeclaration(isDescribedByKDoc = true)
    suspend fun getFavouriteStops(): List<FavouriteStop> = withContext(Dispatchers.IO) {
        Gemini.favourites(this@BaseGeminiFunctionService)
    }
}

/** The work behind the functions, kept apart from the service so it reads plainly. */
internal object Gemini {
    private val CODE = Regex("^\\d{5}$")
    private val LOADS = mapOf("SEA" to "Seats available", "SDA" to "Standing available", "LSD" to "Limited standing")

    private fun enc(s: String): String = URLEncoder.encode(s, "UTF-8")

    private fun get(path: String): String =
        try {
            WidgetStore.get(MainActivity.SITE + path)
        } catch (e: IOException) {
            // Offline, or the site or LTA down: the assistant is told so, in words it can say.
            throw AppFunctionAppUnknownException("SG Bus Timings couldn't reach its server just now. Try again in a moment.")
        }

    fun favourites(c: Context): List<FavouriteStop> {
        val list = WidgetStore.favourites(c)
        return (0 until list.length()).mapNotNull { i ->
            val s = list.optJSONObject(i) ?: return@mapNotNull null
            val code = s.optString("code")
            if (!CODE.matches(code)) null else FavouriteStop(code, s.optString("name").ifBlank { code })
        }
    }

    /** A stop's code and name: a code as it is, a favourite by its name, else the site's search. */
    fun findStop(c: Context, said: String): Pair<String, String> {
        val q = said.trim()
        if (q.length < 2) throw AppFunctionInvalidArgumentException("Say which bus stop: its name or five-digit code.")
        val favs = favourites(c)
        if (CODE.matches(q)) return q to (favs.firstOrNull { it.code == q }?.name ?: q)
        val low = q.lowercase(Locale.ROOT)
        (favs.firstOrNull { it.name.lowercase(Locale.ROOT) == low } ?: favs.firstOrNull { it.name.lowercase(Locale.ROOT).contains(low) })
            ?.let { return it.code to it.name }
        val found = JSONArray(get("/api/places?q=" + enc(q)))
        for (i in 0 until found.length()) {
            val p = found.optJSONObject(i) ?: continue
            if (p.optString("kind") == "stop" && CODE.matches(p.optString("code"))) return p.optString("code") to p.optString("label")
        }
        throw AppFunctionElementNotFoundException("No bus stop called \"$q\" was found in Singapore.")
    }

    fun timings(code: String, name: String, only: List<String>): StopTimings {
        val wanted = only.map { it.trim().uppercase(Locale.ROOT) }.filter { it.isNotEmpty() }.toSet()
        val res = JSONObject(get("/api/bus-arrivals?stop=" + enc(code)))
        val services = res.optJSONArray("services") ?: JSONArray()
        val buses = mutableListOf<BusTimes>()
        for (i in 0 until services.length()) {
            val s = services.optJSONObject(i) ?: continue
            val no = s.optString("serviceNo")
            if (wanted.isNotEmpty() && !NearStops.wanted(wanted, no.uppercase(Locale.ROOT))) continue
            val next = listOf("next", "next2", "next3").mapNotNull { k -> s.optJSONObject(k)?.takeIf { !it.isNull("eta_ms") } }
            if (next.isEmpty()) continue
            val minutes = next.map { (maxOf(0L, it.optLong("eta_ms")) / 60000).toInt() }.toIntArray()
            buses += BusTimes(no, minutes, LOADS[next.first().optString("load")] ?: "")
        }
        buses.sortBy { it.minutes.first() }
        val narrowed = if (wanted.isEmpty()) "" else "," + wanted.joinToString(",")
        return StopTimings(code, name, buses, MainActivity.SITE + "/#" + code + narrowed)
    }

    fun trains(said: String): StationTrains {
        val q = said.trim()
        if (q.length < 2) throw AppFunctionInvalidArgumentException("Say which station: its name or code.")
        val found = JSONArray(get("/api/places?q=" + enc(q)))
        var station: JSONObject? = null
        for (i in 0 until found.length()) {
            val p = found.optJSONObject(i) ?: continue
            if (p.optString("kind") == "station" && p.optString("code").isNotEmpty()) {
                station = p
                break
            }
        }
        if (station == null) throw AppFunctionElementNotFoundException("No MRT or LRT station called \"$q\" was found in Singapore.")
        val codes = station.optString("code")
        val res = JSONObject(get("/api/trains?codes=" + enc(codes.replace('/', ','))))
        val now = res.optLong("now")
        val out = mutableListOf<PlatformTrains>()
        val platforms = res.optJSONArray("platforms") ?: JSONArray()
        for (i in 0 until platforms.length()) {
            val p = platforms.optJSONObject(i) ?: continue
            val heads = p.optJSONArray("heads") ?: JSONArray()
            val trains = p.optJSONArray("trains") ?: JSONArray()
            // [t, head, way, state]: grouped by where they're going; cancelled ones (2) left out.
            val byHead = linkedMapOf<String, MutableList<Int>>()
            for (j in 0 until trains.length()) {
                val t = trains.optJSONArray(j) ?: continue
                if (t.optInt(3) == 2) continue
                val towards = heads.optString(t.optInt(1))
                val list = byHead.getOrPut(towards) { mutableListOf() }
                if (list.size < 3) list += (maxOf(0L, t.optLong(0) - now) / 60).toInt()
            }
            for ((towards, mins) in byHead) out += PlatformTrains(p.optString("line"), towards, mins.toIntArray())
        }
        val first = codes.substringBefore('/')
        return StationTrains(station.optString("label"), codes, out, res.optBoolean("live"), MainActivity.SITE + "/#find/" + enc(first).replace("+", "%20"))
    }

    fun trainStatus(): TrainStatus {
        val res = JSONObject(get("/api/service-alerts"))
        val train = res.optJSONObject("train") ?: throw AppFunctionAppUnknownException("LTA's train service alerts couldn't be reached just now.")
        val status = train.optInt("Status", 1).takeIf { it > 0 } ?: 1
        val segments = train.optJSONArray("AffectedSegments") ?: JSONArray()
        val disruptions = (0 until segments.length()).mapNotNull { i ->
            val s = segments.optJSONObject(i) ?: return@mapNotNull null
            if (s.optInt("Status", status) <= 1 && status <= 1) return@mapNotNull null
            val stations = s.optString("Stations").split(',').map { it.trim() }.filter { it.isNotEmpty() }.joinToString(", ")
            val way = s.optString("Direction").let { if (it.isBlank()) "" else " towards $it" }
            s.optString("Line") + way + (if (stations.isEmpty()) "" else ": $stations")
        }
        val notes = train.optJSONArray("Message") ?: JSONArray()
        val messages = (0 until notes.length()).mapNotNull { i -> notes.optJSONObject(i)?.optString("Content")?.trim()?.takeIf { it.isNotEmpty() } }
        return TrainStatus(status <= 1 && disruptions.isEmpty(), disruptions, messages, MainActivity.SITE + "/#alerts")
    }
}
