const cityInput = document.getElementById("cityInput");
const searchBtn = document.getElementById("searchBtn");

const API = "https://api.open-meteo.com/v1/forecast";
const GEO = "https://geocoding-api.open-meteo.com/v1/search";

let audioContext;
let alarmTimer;
let alarmEnabled = false;
let lastAlertKey = "";


function getWeatherInfo(code) {

    if (code === 0) return ["Clear Sky", "☀️"];
    if (code <= 2) return ["Partly Cloudy", "🌤️"];
    if (code === 3) return ["Cloudy", "☁️"];
    if (code <= 48) return ["Foggy", "🌫️"];
    if (code <= 67) return ["Rain", "🌧️"];
    if (code <= 77) return ["Snow", "❄️"];
    if (code <= 82) return ["Rain Showers", "🌦️"];
    if (code >= 95) return ["Thunderstorm", "⛈️"];

    return ["Unknown", "🌡️"];
}


async function searchCity(city) {

    try {

        const response = await fetch(
            `${GEO}?name=${encodeURIComponent(city)}&count=1&language=en&format=json`
        );

        const data = await response.json();

        if (!data.results || data.results.length === 0) {
            alert("City not found!");
            return;
        }

        const place = data.results[0];

        document.getElementById("cityName").textContent =
            place.name;

        getWeather(
            place.latitude,
            place.longitude
        );

    } catch (error) {

        alert("Unable to search city. Check internet connection.");

    }
}


async function getWeather(latitude, longitude) {

    try {

        const url =
            `${API}?latitude=${latitude}` +
            `&longitude=${longitude}` +
            `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m` +
            `&hourly=temperature_2m,precipitation_probability,precipitation,weather_code` +
            `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max` +
            `&forecast_days=7&timezone=auto`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Weather data unavailable");
        }

        const data = await response.json();

        const current = data.current;

        const [description, icon] =
        getWeatherInfo(current.weather_code);

        document.getElementById("temperature").textContent =
            current.temperature_2m + "°C";

        document.getElementById("description").textContent =
            description;

        document.getElementById("weatherIcon").textContent =
            icon;

        document.getElementById("feelsLike").textContent =
            current.apparent_temperature + "°C";

        document.getElementById("humidity").textContent =
            current.relative_humidity_2m + "%";

        document.getElementById("wind").textContent =
            current.wind_speed_10m + " km/h";

        document.getElementById("uv").textContent =
            data.daily.uv_index_max[0];

        const now = new Date(current.time).getTime();

        const futureIndices = data.hourly.time
            .map((time, index) => ({
                time: new Date(time).getTime(),
                index
            }))
            .filter(item =>
                item.time >= now - 30 * 60 * 1000 &&
                item.time <= now + 6 * 60 * 60 * 1000
            );

        const maxChance = Math.max(
            0,
            ...futureIndices.map(item =>
                data.hourly.precipitation_probability[item.index] || 0
            )
        );

        document.getElementById("rainChance").textContent =
            maxChance + "%";

        showHourly(data);
        showWeekly(data);

        checkRain(data, futureIndices, maxChance);

    } catch (error) {

        console.error(error);
        alert("Weather data could not load!");

    }
}


function showHourly(data) {

    const box = document.getElementById("hourlyForecast");

    const times = data.hourly.time;
    const temperatures = data.hourly.temperature_2m;
    const chances = data.hourly.precipitation_probability;
    const codes = data.hourly.weather_code;

    const now = new Date(data.current.time).getTime();

    let start = times.findIndex(time =>
        new Date(time).getTime() >= now - 60 * 60 * 1000
    );

    if (start < 0) start = 0;

    box.innerHTML = "";

    for (let i = start; i < Math.min(start + 8, times.length); i++) {

        const [condition, icon] = getWeatherInfo(codes[i]);

        const item = document.createElement("div");
        item.className = "forecast-item";

        item.innerHTML = `
            <span>${new Date(times[i]).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit"
            })}</span>
            <span>${icon} ${condition}</span>
            <span>${temperatures[i]}°C</span>
            <span>💧 ${chances[i]}%</span>
        `;

        box.appendChild(item);
    }
}


function showWeekly(data) {

    const box = document.getElementById("weeklyForecast");

    box.innerHTML = "";

    data.daily.time.forEach((date, i) => {

        const [condition, icon] =
        getWeatherInfo(data.daily.weather_code[i]);

        const item = document.createElement("div");

        item.className = "forecast-item";

        item.innerHTML = `
            <span>${new Date(date + "T12:00:00")
                .toLocaleDateString([], { weekday: "long" })}</span>
            <span>${icon} ${condition}</span>
            <span>${data.daily.temperature_2m_max[i]}° /
                ${data.daily.temperature_2m_min[i]}°C</span>
            <span>💧 ${data.daily.precipitation_probability_max[i]}%</span>
        `;

        box.appendChild(item);
    });
}


function checkRain(data, futureIndices, maxChance) {

    const currentCode = data.current.weather_code;

    const rainingCodes = [
        51, 53, 55, 56, 57,
        61, 63, 65, 66, 67,
        80, 81, 82, 95, 96, 99
    ];

    const rainingNow = rainingCodes.includes(currentCode);

    const rainExpected = futureIndices.some(item => {

        const chance =
            data.hourly.precipitation_probability[item.index] || 0;

        const amount =
            data.hourly.precipitation[item.index] || 0;

        return chance >= 45 || amount >= 0.2;

    });

    const message = document.getElementById("alertMessage");

    if (rainingNow) {
        message.textContent = "🚨 Rain is detected right now!";
    } else if (rainExpected) {
        message.textContent =
            `⚠️ Rain may arrive soon! Highest chance: ${maxChance}%.`;
    } else {
        message.textContent = "No significant rain expected soon.";
        lastAlertKey = "";
        return;
    }

    if (alarmEnabled) {

        const key = rainingNow ? "rain-now" : "rain-soon";

        if (key !== lastAlertKey) {
            lastAlertKey = key;
            startAlarm(rainingNow);
        }

    }
}


function startAlarm(rainingNow) {

    stopAlarm();

    if (!audioContext) return;

    document.getElementById("alertMessage").textContent =
        rainingNow ?
        "🚨 Rain detected! Please be prepared." :
        "🚨 Rain expected soon! Please be prepared.";

    let oscillator = audioContext.createOscillator();
    let gain = audioContext.createGain();

    oscillator.type = "sawtooth";
    oscillator.frequency.value = 750;

    gain.gain.value = 0.08;

    oscillator.connect(gain);
    gain.connect(audioContext.destination);

    oscillator.start();

    let high = false;

    alarmTimer = setInterval(() => {

        high = !high;

        oscillator.frequency.setTargetAtTime(
            high ? 950 : 650,
            audioContext.currentTime,
            0.05
        );

    }, 450);

    const voice = new SpeechSynthesisUtterance(
        rainingNow ?
        "Rain alert! Rain is detected in your area." :
        "Warning! Rain is expected soon. Please be prepared."
    );

    voice.volume = 1;
    voice.rate = 0.9;

    speechSynthesis.cancel();
    speechSynthesis.speak(voice);

    window.activeOscillator = oscillator;
    window.activeGain = gain;
}


function stopAlarm() {

    if (alarmTimer) {
        clearInterval(alarmTimer);
        alarmTimer = null;
    }

    if (window.activeOscillator) {

        try {
            window.activeOscillator.stop();
        } catch (error) {}

        window.activeOscillator = null;
    }

    if (window.activeGain) {
        window.activeGain.disconnect();
        window.activeGain = null;
    }

    speechSynthesis.cancel();
}


document.getElementById("enableAlarm")
    .addEventListener("click", async() => {

        const AudioContextClass =
            window.AudioContext || window.webkitAudioContext;

        if (!AudioContextClass) {
            alert("Audio is not supported in this browser.");
            return;
        }

        audioContext = audioContext || new AudioContextClass();

        if (audioContext.state === "suspended") {
            await audioContext.resume();
        }

        alarmEnabled = true;

        document.getElementById("alertMessage").textContent =
            "Rain alerts enabled! Monitoring forecast.";

        // Check weather again when alert is enabled.
        if (window.lastCoordinates) {
            getWeather(
                window.lastCoordinates.latitude,
                window.lastCoordinates.longitude
            );
        }
    });


document.getElementById("stopAlarm")
    .addEventListener("click", stopAlarm);


searchBtn.addEventListener("click", () => {

    const city = cityInput.value.trim();

    if (city) {
        searchCity(city);
    }

});


cityInput.addEventListener("keydown", event => {

    if (event.key === "Enter") {
        searchBtn.click();
    }

});


document.getElementById("locationBtn")
    .addEventListener("click", () => {

        if (!navigator.geolocation) {
            alert("Location not supported.");
            return;
        }

        navigator.geolocation.getCurrentPosition(position => {

            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;

            document.getElementById("cityName").textContent =
                "Your Location";

            getWeather(latitude, longitude);

        }, () => {
            alert("Please allow location access.");
        });

    });


// Search default city on startup
searchCity("Bhubaneswar");
// MULTIPLE LOCATION RAIN ALERT SYSTEM

const savedLocations = [
    { name: "Bhubaneswar, Odisha", lat: 20.2961, lon: 85.8245 },
    { name: "Delhi, India", lat: 28.6139, lon: 77.2090 },
    { name: "Mumbai, Maharashtra", lat: 19.0760, lon: 72.8777 },
    { name: "Kolkata, West Bengal", lat: 22.5726, lon: 88.3639 },
    { name: "Seoul, South Korea", lat: 37.5665, lon: 126.9780 },
    { name: "Busan, South Korea", lat: 35.1796, lon: 129.0756 }
];

async function checkAllLocations() {
    for (const place of savedLocations) {
        try {
            const url =
                `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&hourly=precipitation_probability,precipitation&forecast_days=1&timezone=auto`;

            const response = await fetch(url);
            const data = await response.json();

            const rainChance = data.hourly.precipitation_probability[0];
            const rainAmount = data.hourly.precipitation[0];

            if (rainChance >= 45 || rainAmount >= 0.2) {
                console.log(
                    `Rain alert for ${place.name}: ${rainChance}% chance`
                );
            }

        } catch (error) {
            console.log("Weather check failed:", place.name);
        }
    }
}

// Check every 10 minutes
checkAllLocations();
setInterval(checkAllLocations, 10 * 60 * 1000);