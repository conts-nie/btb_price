import { describe, expect, it } from "vitest";
import { parseGoogleMapsUrl } from "./googleMapsLink";

describe("parseGoogleMapsUrl", () => {
  it("reads the pin (!3d/!4d), not the @ viewport center", () => {
    const url =
      `https://www.google.com/maps/place/13°06'10.5"N+103°12'04.3"E/@13.1028481,103.201345,53m/data=!3m1!1e3!4m4!3m3!8m2!3d13.1029121!4d103.2011916?entry=ttu`;
    const r = parseGoogleMapsUrl(url);
    expect(r).toMatchObject({ ok: true, source: "pin", latStr: "13.1029121", lngStr: "103.2011916" });
  });

  it("uses the business pin after the place id, not an earlier searched coordinate", () => {
    // Real URL copied from Google Maps for Forest Coffee and Bakery (Battambang).
    const url =
      "https://www.google.com/maps/place/Forest+Coffee+and+Bakery/@13.1029258,103.2011856,53m/data=!3m1!1e3!4m12!1m5!3m4!2zMTPCsDA2JzEwLjUiTiAxMDPCsDEyJzA0LjMiRQ!8m2!3d13.1029121!4d103.2011916!3m5!1s0x3105498b8ea01335:0xebb35291dd1ac921!8m2!3d13.1028399!4d103.2013424!16s%2Fg%2F11f4qy01z8?entry=ttu&g_ep=EgoyMDI2MTIwNi4wIKXMDSoASAFQAw%3D%3D";
    const r = parseGoogleMapsUrl(url);
    expect(r).toMatchObject({ ok: true, source: "place", latStr: "13.1028399", lngStr: "103.2013424" });
  });

  it("prefers the place-id pair even if it comes first", () => {
    const url =
      "https://www.google.com/maps/place/X/@13.1,103.1,75m/data=!4m6!3m5!1s0x0:0x1!8m2!3d13.1030500!4d103.2014400!3m4!2zabc!8m2!3d13.2!4d103.3";
    expect(parseGoogleMapsUrl(url)).toMatchObject({ ok: true, source: "place", latStr: "13.1030500" });
  });

  it("reads ?q=lat,lng and ?query=lat,lng", () => {
    expect(parseGoogleMapsUrl("https://www.google.com/maps?q=13.107026,103.196743")).toMatchObject({
      ok: true, source: "coords", lat: 13.107026, lng: 103.196743,
    });
    expect(
      parseGoogleMapsUrl("https://www.google.com/maps/search/?api=1&query=13.107026,103.196743")
    ).toMatchObject({ ok: true, source: "coords" });
  });

  it("marks a bare @lat,lng URL as low-confidence viewport", () => {
    const r = parseGoogleMapsUrl("https://www.google.com/maps/@13.1069,103.1967,17z");
    expect(r).toMatchObject({ ok: true, source: "viewport" });
  });

  it("flags short links so the server can resolve them", () => {
    expect(parseGoogleMapsUrl("https://maps.app.goo.gl/abc123")).toEqual({ ok: false, reason: "short-link" });
  });

  it("rejects non-Google and non-maps URLs", () => {
    expect(parseGoogleMapsUrl("https://example.com/maps/@13.1,103.1,17z")).toEqual({ ok: false, reason: "not-google" });
    expect(parseGoogleMapsUrl("https://www.google.com/search?q=lucky")).toEqual({ ok: false, reason: "not-google" });
    expect(parseGoogleMapsUrl("hello")).toEqual({ ok: false, reason: "not-google" });
  });

  it("rejects out-of-range coordinates", () => {
    expect(parseGoogleMapsUrl("https://www.google.com/maps?q=95.0,103.0")).toEqual({ ok: false, reason: "out-of-range" });
  });
});
