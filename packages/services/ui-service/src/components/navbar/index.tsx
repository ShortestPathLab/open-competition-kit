import { ThemeToggle } from "@/components/theme-toggle";
import { DesktopActions, MobileActions } from "./account-actions";
import { DesktopNavbar, MobileNavbar } from "./chrome";
import { Brand, NavLinks } from "./nav-links";
import { useNavbar } from "./use-navbar";

export function Navbar({
  appName,
  icon,
  loading = false,
}: {
  appName?: string;
  /** The organiser's picture from the config. Absent, the bar shows no picture. */
  icon?: string;
  /**
   * Whether the config is still on its way. The bar then holds the name's place
   * and shows nothing in it, so the kit's own name does not flash up on a site
   * that has one of its own.
   */
  loading?: boolean;
}) {
  const { banner, signOut, ...account } = useNavbar();
  const brand = (
    <Brand appName={loading ? undefined : appName || "Open Competition Kit"} icon={icon} />
  );

  return (
    <>
      <DesktopNavbar
        brand={brand}
        navLinks={<NavLinks variant="desktop" />}
        banner={banner}
        actions={
          <>
            <ThemeToggle />
            <DesktopActions {...account} onSignOut={signOut} />
          </>
        }
      />
      <MobileNavbar
        brand={brand}
        navLinks={<NavLinks variant="mobile" />}
        actions={<MobileActions {...account} onSignOut={signOut} />}
        banner={banner}
      />
    </>
  );
}
