import { Archivo, Instrument_Sans } from "next/font/google";
import "./globals.css";

const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

const instrument = Instrument_Sans({
  subsets: ["latin"],
  variable: "--font-instrument",
  display: "swap",
});

export const metadata = {
  title: "AREOS | AI-based Renewable Energy Optimization System",
  description:
    "AREOS predicts solar output from sensor readings and decides when a home should run on solar, solar plus grid, or grid. Held-out R² 0.995, running on an ESP32.",
  applicationName: "AREOS",
  authors: [{ name: "Vaibhav Sharma" }, { name: "Pranshu Jain" }],
  keywords: ["solar forecasting", "ESP32", "machine learning", "IoT", "renewable energy", "SVR"],
  openGraph: {
    title: "AREOS | Solar power forecasting on an ESP32",
    description:
      "Scroll through one real day at a solar plant while the model predicts its output, 15 minutes at a time.",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "AREOS title over a solar plant before dawn" }],
    type: "website",
  },
  twitter: { card: "summary_large_image", images: ["/og.jpg"] },
};

export const viewport = {
  themeColor: "#0f1630",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-theme="areos" className={`${archivo.variable} ${instrument.variable}`}>
      <body>{children}</body>
    </html>
  );
}
