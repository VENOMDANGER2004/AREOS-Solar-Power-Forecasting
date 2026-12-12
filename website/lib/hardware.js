// Parts, pins and wiring rules of the ESP32 node, from the repository README.
export const PARTS = [
  {
    id: "esp32",
    name: "ESP32 DevKit V1",
    role: "Controller",
    pins: "Runs everything",
    detail:
      "Reads the sensors every 2 seconds, averages them every 15 minutes, computes the same features as the Python pipeline and runs the IoT model from areos_model.h: 1,046 support vectors, about 38 kB of flash. Wi-Fi is only used for the clock (NTP) and an optional JSON upload.",
  },
  {
    id: "panel",
    name: "Solar panel, 10 to 20 W",
    role: "Energy source",
    pins: "Through the divider and ACS712",
    detail:
      "A 12 V class panel with an open-circuit voltage up to 22 V. Its voltage and current are measured so the node can compare real output with what the model expected.",
  },
  {
    id: "ldr",
    name: "LDR with 330 Ω resistor",
    role: "Sunlight",
    pins: "GPIO34",
    detail:
      "A GL5528 light-dependent resistor in a divider (330 Ω to 3.3 V, LDR to ground). The firmware turns its resistance into irradiance in kW/m². Calibrate it against a reference before trusting the decisions.",
  },
  {
    id: "dht11",
    name: "DHT11 module",
    role: "Air temperature",
    pins: "GPIO4",
    detail: "Air temperature feeds the temperature-corrected irradiance feature, since hot panels produce less.",
  },
  {
    id: "divider",
    name: "Voltage divider, 100 kΩ and 10 kΩ",
    role: "Panel voltage",
    pins: "GPIO35",
    detail: "Divides by 11, so 36 V at the panel reads as 3.3 V at the pin. Use 1 % resistors.",
  },
  {
    id: "acs712",
    name: "ACS712-5A current sensor",
    role: "Panel current",
    pins: "GPIO32",
    detail:
      "Sits in the panel's positive line. Its 0 to 5 V output goes through a 10 kΩ and 20 kΩ divider so the pin never sees more than 3.3 V. An INA219 on I²C (GPIO21 and 22) can replace it.",
  },
  {
    id: "relay",
    name: "Relay module, 5 V",
    role: "Switches the load",
    pins: "GPIO26",
    detail:
      "Optocoupled and active LOW. The normally open side connects the battery and solar supply, the normally closed side the grid adapter.",
  },
  {
    id: "leds",
    name: "Three LEDs with 220 Ω resistors",
    role: "Decision lights",
    pins: "GPIO25, 27, 13",
    detail: "Green for solar priority, yellow for hybrid, red for grid only.",
  },
];

export const PINS = [
  ["GPIO34", "LDR and 330 Ω junction", "ADC1, input only"],
  ["GPIO35", "Voltage divider midpoint", "ADC1, input only. 3.3 V at the pin is 36 V at the panel"],
  ["GPIO32", "ACS712 OUT through 10 kΩ and 20 kΩ", "ADC1"],
  ["GPIO4", "DHT11 DATA", "Add 10 kΩ to 3.3 V for a bare sensor"],
  ["GPIO26", "Relay IN", "Active LOW by default"],
  ["GPIO25, 27, 13", "Green, yellow, red LED", "220 Ω series resistors"],
  ["GPIO21, 22", "INA219 SDA, SCL", "Only when USE_INA219 is 1"],
  ["3.3 V", "LDR divider, DHT11, INA219", ""],
  ["VIN (5 V)", "ACS712, relay module", "Board powered over USB or a 5 V supply"],
  ["GND", "Everything, including panel negative", "One common ground"],
];

export const SAFETY = [
  "ESP32 pins take at most 3.3 V. That is why the panel voltage goes through the divide-by-11 divider and the ACS712 output through its own divider.",
  "Only ADC1 pins (GPIO32 to 39) are used. ADC2 pins stop working while Wi-Fi is on.",
  "Keep the demo on low-voltage DC. If the relay switches a mains adapter, that wiring stays inside a closed, fused enclosure.",
];
