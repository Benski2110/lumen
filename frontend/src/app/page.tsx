import Link from "next/link";
import HomeForRole from "@/components/home/HomeForRole";
import HomeHero from "@/components/home/HomeHero";
import HomeStatus from "@/components/home/HomeStatus";
import PathScroll from "@/components/home/PathScroll";
import Roles from "@/components/home/Roles";

export default function Home() {
  return (
    <HomeForRole>
      <main>
        <HomeHero
          headline="Plan an AUI degree semester by semester, with every catalog rule checked as you go."
          text="Built for students and their peer mentors. Lumen suggests and explains; you and your mentor decide."
          actions={
            <>
              <Link href="/planner" className="btn btn-primary">
                Open the planner
              </Link>
              <Link href="/advisor" className="btn">
                Ask Lumen
              </Link>
            </>
          }
          aside={<HomeStatus />}
        />

        {/* The showpiece is its own rounded panel, set apart from the hero's by a band of page. */}
        <div className="mx-auto max-w-[1500px] px-3 md:px-5">
          <PathScroll />
        </div>

        <Roles />
      </main>
    </HomeForRole>
  );
}
