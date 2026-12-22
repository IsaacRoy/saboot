import type { Metadata } from "next";
import Link from "next/link";
import { Film } from "@/components/film";
import { Mark } from "@/components/shell";
import { FILM_BYTES } from "@/lib/server/range";

// A new cut gets a new address, so a browser never joins pieces of two films.
const site = "https://saboot.isaacroy000.workers.dev", film = `/pitch.mp4?v=${FILM_BYTES}`;
const title = "Saboot: win the chargeback before it’s filed", description = "The pitch film, under five minutes.";
export const metadata: Metadata = {
  title: "Pitch film", description,
  metadataBase: new URL(site),
  openGraph: { title, description, url: "/pitch", type: "video.other", images: [{ url: "/pitch.jpg", width: 1920, height: 1080 }], videos: [{ url: site + film, type: "video/mp4", width: 1920, height: 1080 }] },
  twitter: { card: "summary_large_image", title, description, images: ["/pitch.jpg"] },
};

export default function Pitch() {
  return (
    <main className="film">
      <header>
        <Link className="brand" href="/"><Mark /> Saboot</Link>
        <nav><a href="https://github.com/IsaacRoy/saboot">Code</a><Link className="btn" href="/">Try the demo</Link></nav>
      </header>
      <h1>Win the chargeback before it’s filed</h1>
      <Film src={film} />
      <p className="small">The screens are the live app. The shop, its buyers and the results are simulated. The narrator is an AI voice.</p>
    </main>
  );
}
