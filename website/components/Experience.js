"use client";
import ScrollDirector from "./ScrollDirector";
import Stage from "./Stage";
import Nav from "./Nav";
import Hud from "./Hud";
import Hero from "./sections/Hero";
import Goal from "./sections/Goal";
import Circuits from "./sections/Circuits";
import Built from "./sections/Built";
import Results from "./sections/Results";
import Deck from "./sections/Deck";
import Impact from "./sections/Impact";
import Improvements from "./sections/Improvements";
import Footer from "./sections/Footer";

export default function Experience() {
  return (
    <>
      <ScrollDirector />
      <a href="#goal" className="skip-link btn btn-sm btn-primary">
        Skip to content
      </a>
      <Stage />
      <div className="stage-scrim" aria-hidden="true" />
      <div className="letterbox" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />
      <Nav />
      <Hud />
      <div id="smooth-wrapper">
        <div id="smooth-content">
          <main id="main">
            <Hero />
            <Goal />
            <Circuits />
            <Built />
            <Results />
            <Deck />
            <Impact />
            <Improvements />
          </main>
          <Footer />
        </div>
      </div>
    </>
  );
}
