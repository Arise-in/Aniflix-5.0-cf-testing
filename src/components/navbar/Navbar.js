"use client";
import React, { useEffect, useState, useRef } from "react";
import Image from "next/image";
import {
  DropdownItem,
  DropdownTrigger,
  Dropdown,
  DropdownMenu,
  DropdownSection,
  Avatar,
  useDisclosure,
} from "@nextui-org/react";
import Link from "next/link";
import styles from "../../styles/Navbar.module.css";
import { useAuth } from "@/components/providers/AuthContext";
import {
  FeedbackIcon,
  LoginIcon,
  LogoutIcon,
  SettingsIcon,
  ProfileIcon,
  HomeIcon,
  CatalogIcon,
  TrendingIcon,
  MovieIcon,
  ScheduleIcon,
  HindiDubIcon,
  SenseIcon,
} from "@/lib/SvgIcons";
import { EconomyStatusPill } from "@/components/economy/EconomyWidgets";
import {
  motion,
  useScroll,
  useMotionValueEvent,
  AnimatePresence,
} from "framer-motion";
import Feedbackform from "./Feedbackform";
import NotificationPanel from "./NotificationPanel";
import { useTitle, useSearchbar } from "@/lib/store";
import { useStore } from "zustand";
import { useAuthModal } from "@/components/AuthModal";
import { db } from "@/lib/firebase";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { getRolePermissions } from "@/lib/rbac";
import { BRAND_TILE_ICON_SRC } from "@/lib/themeBrand";
import { useHomeLayoutEditor } from "@/lib/store";
import { LayoutGrid } from "lucide-react";

function Navbarcomponent() {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isHomePage = pathname === "/";
  const animetitle = useStore(useTitle, (state) => state.animetitle);
  const { isOpen, onOpen, onOpenChange } = useDisclosure();
  const { openAuthModal } = useAuthModal();
  const iconClasses =
    "w-5 h-5 text-xl text-default-500 pointer-events-none flex-shrink-0";
  const [isScrolled, setIsScrolled] = useState(false);
  const { user, userProfile, loading, signOut } = useAuth();
  const rolePermissions = getRolePermissions(userProfile?.role);
  const [hidden, setHidden] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const { scrollY } = useScroll();
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationType, setNotificationType] = useState("none"); // 'none' | 'friend_request' | 'recommendation' | 'mixed'
  const [adminReadTrigger, setAdminReadTrigger] = useState(0);
  const notificationRef = useRef(null);
  const isFirstLoadNotificationsRef = useRef(true);
  const desktopMenuRef = useRef(null);
  const openHomeLayout = useHomeLayoutEditor((state) => state.open);
  const showHomeMinimalChrome = false;

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        notificationRef.current &&
        !notificationRef.current.contains(event.target)
      ) {
        setShowNotifications(false);
      }
      if (
        desktopMenuRef.current &&
        !desktopMenuRef.current.contains(event.target)
      ) {
        setDesktopMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    setDesktopMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleEsc = (event) => {
      if (event.key === "Escape") {
        setDesktopMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const html = document.documentElement;
    const body = document.body;
    if (!desktopMenuOpen) {
      body.classList.remove("desktop-menu-open");
      return;
    }
    body.classList.add("desktop-menu-open");
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.classList.remove("desktop-menu-open");
    };
  }, [desktopMenuOpen]);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      setNotificationType("none");
      isFirstLoadNotificationsRef.current = true;
      return;
    }

    const personalQ = query(
      collection(db, "users", user.uid, "notifications"),
      where("read", "==", false),
    );

    let unsubscribeQueue = () => {};
    let activeQueueDocs = [];
    let activePersonalDocs = [];

    const updateAllNotifications = (personalDocs, queueDocs) => {
      let readRequests = [];
      try {
        readRequests = JSON.parse(localStorage.getItem(`read_admin_requests_${user.uid}`) || "[]");
      } catch (e) {
        console.error(e);
      }

      const virtualAlerts = (userProfile?.role === "admin" || userProfile?.role === "super_admin")
        ? queueDocs.filter(docSnap => !readRequests.includes(docSnap.id)).map((docSnap) => {
            const data = docSnap.data();
            const title = data.type === "NEW_ANIME" ? "New Anime Submission Request" : "New Episode Upload Request";
            const message = data.type === "NEW_ANIME"
              ? `Studio "${data.studioName}" requested to add a new anime: "${data.payload?.title || 'Unknown'}".`
              : `Studio "${data.studioName}" submitted Ep ${data.payload?.episodeNumber || '?'} for "${data.payload?.animeName || 'Unknown'}".`;
            return {
              id: `admin_pending_${docSnap.id}`,
              type: "admin_alert",
              title,
              message,
              read: false,
              createdAt: data.createdAt,
              data: {
                requestId: docSnap.id,
                requestType: data.type,
                studioName: data.studioName,
                senderAvatar: data.studioAvatar || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(data.studioName)}&backgroundColor=7000ff&fontFamily=monospace&bold=true`,
                link: "/creator/dashboard"
              }
            };
          })
        : [];

      const merged = [...personalDocs, ...virtualAlerts];
      setUnreadCount(merged.length);

      if (merged.length === 0) {
        setNotificationType("none");
      } else {
        const hasFriendRequest = merged.some((n) => n.type === "friend_request");
        const hasRecommendation = merged.some(
          (n) =>
            n.type === "recommendation" ||
            n.type === "anime_recommendation" ||
            n.type === "video_recommendation" ||
            n.type === "episode_recommendation" ||
            n.type === "share"
        );
        const hasAdminAlert = merged.some((n) => n.type === "admin_alert");

        if (hasAdminAlert || (hasFriendRequest && hasRecommendation)) {
          setNotificationType("mixed");
        } else if (hasFriendRequest) {
          setNotificationType("friend_request");
        } else if (hasRecommendation) {
          setNotificationType("recommendation");
        } else {
          setNotificationType("other");
        }
      }
    };

    const unsubscribePersonal = onSnapshot(personalQ, (snapshot) => {
      activePersonalDocs = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

      if (!isFirstLoadNotificationsRef.current && snapshot.docChanges().length > 0) {
        snapshot.docChanges().forEach((change) => {
          if (change.type === "added") {
            const notif = change.doc.data();
            if (notif.type !== "admin_alert") {
              toast.info(notif.message || "New activity notification received!");
            }
          }
        });
      }

      updateAllNotifications(activePersonalDocs, activeQueueDocs);
    });

    if (userProfile?.role === "admin" || userProfile?.role === "super_admin") {
      const queueQ = query(
        collection(db, "admin_approval_queue"),
        where("status", "==", "PENDING")
      );

      unsubscribeQueue = onSnapshot(queueQ, (snapshot) => {
        activeQueueDocs = snapshot.docs;

        if (!isFirstLoadNotificationsRef.current && snapshot.docChanges().length > 0) {
          snapshot.docChanges().forEach((change) => {
            if (change.type === "added") {
              const data = change.doc.data();
              const title = data.type === "NEW_ANIME" ? "New Anime Submission Request" : "New Episode Upload Request";
              const message = data.type === "NEW_ANIME"
                ? `Studio "${data.studioName}" requested to add a new anime: "${data.payload?.title || 'Unknown'}".`
                : `Studio "${data.studioName}" submitted Ep ${data.payload?.episodeNumber || '?'} for "${data.payload?.animeName || 'Unknown'}".`;

              toast.custom((t) => (
                <div className="flex w-[350px] sm:w-[400px] gap-3.5 rounded-[24px] bg-[#0c0c0c]/95 border border-red-500/25 p-5 shadow-2xl backdrop-blur-xl">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-500/10 text-red-400 border border-red-500/20">
                    <svg className="h-5 w-5 animate-bounce text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-black text-white tracking-wider uppercase">{title}</p>
                    <p className="mt-1 text-xs text-white/60 leading-relaxed font-medium">{message}</p>
                    <div className="mt-4 flex gap-2">
                      <button
                        onClick={() => {
                          toast.dismiss(t);
                          router.push("/creator/dashboard");
                        }}
                        className="rounded-xl bg-red-600 px-3.5 py-2 text-[10px] font-extrabold text-white hover:bg-red-500 transition shadow-lg shadow-red-500/10"
                      >
                        Review Submission
                      </button>
                      <button
                        onClick={() => toast.dismiss(t)}
                        className="rounded-xl bg-white/5 border border-white/5 px-3 py-2 text-[10px] font-extrabold text-white/50 hover:bg-white/10 hover:text-white transition"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
              ), { duration: 10000 });

              import("@/lib/browserNotifications").then(({ showSystemNotification }) => {
                showSystemNotification({
                  title,
                  body: message,
                  data: { link: "/creator/dashboard" }
                });
              }).catch((e) => console.warn(e));
            }
          });
        }

        updateAllNotifications(activePersonalDocs, activeQueueDocs);
      });
    }

    const timer = setTimeout(() => {
      isFirstLoadNotificationsRef.current = false;
    }, 1500);

    return () => {
      unsubscribePersonal();
      unsubscribeQueue();
      clearTimeout(timer);
    };
  }, [user, userProfile, adminReadTrigger, router]);

  const getRingColor = () => {
    switch (notificationType) {
      case "friend_request":
        return "ring-green-500";
      case "recommendation":
        return "ring-yellow-500";
      case "mixed":
        return "ring-red-500";
      default:
        return "ring-primary";
    }
  };

  const getNotificationButtonColor = () => {
    switch (notificationType) {
      case "friend_request":
        return "bg-green-500/20 text-green-400";
      case "recommendation":
        return "bg-yellow-500/20 text-yellow-400";
      case "mixed":
        return "bg-red-500/20 text-red-400";
      default:
        return "bg-primary/20 text-primary";
    }
  };

  useMotionValueEvent(scrollY, "change", (latest) => {
    const previous = scrollY.getPrevious();
    if (latest > previous && latest > 150) {
      setHidden(true);
    } else {
      setHidden(false);
    }
    if (latest > 10) {
      setIsScrolled(true);
    } else {
      setIsScrolled(false);
    }
  });

  useEffect(() => {
    const handleKeyDown = (e) => {
      const isSearchShortcut =
        (e.ctrlKey || e.metaKey) &&
        (e.code === "KeyS" || e.key?.toLowerCase() === "s");
      if (isSearchShortcut) {
        e.preventDefault();
        useSearchbar.setState({ Isopen: !useSearchbar.getState().Isopen });
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleSignOut = async () => {
    await signOut();
  };

  const launchHomeLayout = () => {
    setDesktopMenuOpen(false);
    openHomeLayout("desktop-menu");
    if (pathname !== "/") {
      router.push("/");
    }
  };

  const navbarClass = `${isHomePage ? styles.homenavbar : styles.navbar} ${isScrolled ? styles.navbarscroll : ""}`;

  const desktopMenuItems = [
    {
      key: "home",
      label: "Home",
      href: "/",
      icon: <HomeIcon className={styles.menuItemIcon} />,
    },
    {
      key: "browse",
      label: "Browse Anime",
      href: "/anime/catalog",
      icon: <CatalogIcon className={styles.menuItemIcon} />,
    },
    {
      key: "discover",
      label: "Discover",
      href: "/anime/catalog?sortby=TRENDING_DESC",
      icon: <TrendingIcon className={styles.menuItemIcon} />,
    },
    {
      key: "movies",
      label: "Movies",
      href: "/anime/catalog?format=MOVIE",
      icon: <MovieIcon className={styles.menuItemIcon} />,
    },
    {
      key: "hindi",
      label: "Hindi Dubbed",
      href: "/anime/catalog?dub=hindi",
      icon: <HindiDubIcon className={styles.menuItemIcon} />,
    },
    {
      key: "ai",
      label: "Aniflix Sense",
      href: "/ai",
      icon: <SenseIcon className={styles.menuItemIcon} />,
    },
    {
      key: "economy",
      label: "Quests",
      href: "/economy",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          className={styles.menuItemIcon}
        >
          <path d="M13 2 4 14h7l-1 8 10-12h-7l0-8z" />
        </svg>
      ),
    },
    {
      key: "schedule",
      label: "Schedule",
      href: "/#schedule",
      icon: <ScheduleIcon className={styles.menuItemIcon} />,
    },
    {
      key: "random",
      label: "Random",
      href: "/anime/catalog?sortby=POPULARITY_DESC",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          className={styles.menuItemIcon}
        >
          <path d="M16 3h5v5" />
          <path d="M4 20 21 3" />
          <path d="M21 16v5h-5" />
          <path d="m15 15 6 6" />
          <path d="M4 4h5" />
        </svg>
      ),
    },
    {
      key: "history",
      label: "History",
      href: "/profile",
      icon: (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          className={styles.menuItemIcon}
        >
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v5l3 2" />
        </svg>
      ),
    },
    {
      key: "settings",
      label: "Settings",
      href: "/settings",
      icon: <SettingsIcon className={styles.menuItemIcon} />,
    },
  ];

  const isDesktopItemActive = (item) => {
    if (item.key === "schedule") return false;
    if (item.key === "history")
      return pathname === "/profile" || pathname.startsWith("/profile/");

    const [targetPath, queryString = ""] = item.href.split("?");
    if (pathname !== targetPath) return false;
    if (!queryString) return true;

    const targetParams = new URLSearchParams(queryString);
    return Array.from(targetParams.entries()).every(
      ([key, value]) => searchParams.get(key) === value,
    );
  };

  return (
    <>
      <motion.nav
        className={navbarClass}
        variants={{
          visible: { y: 0 },
          hidden: { y: "-100%" },
        }}
        animate={hidden ? "hidden" : "visible"}
        transition={{ duration: 0.3, ease: "easeInOut" }}
      >
        <div className={styles.navleft}>
          <button
            type="button"
            aria-label="Open desktop menu"
            className={`${styles.desktopMenuTrigger} ${desktopMenuOpen ? styles.desktopMenuTriggerOpen : ""}`}
            onClick={() => setDesktopMenuOpen(true)}
          >
            <span />
            <span />
          </button>

          <div className={styles.logoContainer}>
            <Link href="/" className={styles.logoLink}>
              <Image
                src="/aniflix-logo.svg"
                alt="ANIFLIX"
                width={108}
                height={31}
                style={{ width: '108px', height: 'auto' }}
                priority
              />
            </Link>
          </div>
        </div>
        <div className={styles.navright}>
          <button
            type="button"
            title="Search"
            onClick={() => useSearchbar.setState({ Isopen: true })}
            className="w-[26px] h-[26px] outline-none"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
              <path
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M15 15l6 6m-11-4a7 7 0 110-14 7 7 0 010 14z"
              ></path>
            </svg>
          </button>

          {!showHomeMinimalChrome && user && (
            <EconomyStatusPill compact className="inline-flex" />
          )}

          {!showHomeMinimalChrome && user && (userProfile?.role === "creator" || userProfile?.role === "admin" || userProfile?.role === "super_admin") && (
            <button
              onClick={() => {
                if (pathname === "/creator/dashboard") {
                  window.dispatchEvent(new CustomEvent('open-creator-add-modal'));
                } else {
                  router.push("/creator/dashboard?add=true");
                }
              }}
              title="Add Content"
              className="flex items-center justify-center !w-[28px] !h-[28px] rounded-full !bg-red-500 hover:!bg-red-600 font-bold text-white transition hover:shadow-[0_0_15px_rgba(239,68,68,0.4)] cursor-pointer"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-[15px] w-[15px]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
            </button>
          )}

          {!showHomeMinimalChrome && user && (
            <div className="relative" ref={notificationRef}>
              <button
                onClick={() => setShowNotifications(!showNotifications)}
                className={`relative w-[26px] h-[26px] p-0 rounded-full transition-all duration-200 flex items-center justify-center ${
                  showNotifications && unreadCount > 0
                    ? getNotificationButtonColor()
                    : "hover:bg-white/10"
                }`}
              >
                <svg
                  className="w-6 h-6 text-white"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                  />
                </svg>
                {unreadCount > 0 && (
                  <span
                    className={`absolute -top-0.5 -right-0.5 w-4 h-4 text-[9px] font-bold text-white rounded-full flex items-center justify-center ${
                      notificationType === "friend_request"
                        ? "bg-green-500"
                        : notificationType === "recommendation"
                          ? "bg-yellow-500"
                          : notificationType === "mixed"
                            ? "bg-red-500"
                            : "bg-primary"
                    }`}
                  >
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>
            </div>
          )}

          <Dropdown
            placement="bottom-end"
            classNames={{
              base: "before:bg-default-200",
              content:
                "py-1 px-1 border border-default-200 bg-gradient-to-br from-white to-default-200 dark:from-default-50 dark:to-black",
            }}
          >
            <DropdownTrigger>
              <Avatar
                isBordered
                className={`transition-transform cursor-pointer w-[27px] h-[27px] ${!showHomeMinimalChrome && unreadCount > 0 ? `ring-2 ${getRingColor()} ring-offset-1 ring-offset-black/50` : ""}`}
                color={
                  !showHomeMinimalChrome && unreadCount > 0
                    ? "default"
                    : "primary"
                }
                name={userProfile?.username || user?.displayName || "User"}
                size="sm"
                src={
                  userProfile?.avatarURL ||
                  user?.photoURL ||
                  "https://iili.io/fiPveqJ.md.jpg"
                }
              />
            </DropdownTrigger>
            {user ? (
              <DropdownMenu aria-label="Profile Actions" variant="flat">
                <DropdownItem
                  key="info"
                  className="h-auto gap-2 py-3 items-start"
                >
                  <p className="font-semibold">Signed in as</p>
                  <p className="font-semibold">
                    {userProfile?.username || user?.displayName || user?.email}
                  </p>
                  <div className="mt-2">
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-semibold text-white/75">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          userProfile?.isBanned
                            ? "bg-red-400"
                            : userProfile?.isSuspended
                              ? "bg-orange-400"
                              : userProfile?.isVerified
                                ? "bg-yellow-400"
                                : "bg-white/40"
                        }`}
                      />
                      <span>
                        {String(userProfile?.role || "user").replace("_", " ")}
                      </span>
                    </div>
                  </div>
                </DropdownItem>
                {(userProfile?.role === "creator" ||
                  userProfile?.role === "admin" ||
                  userProfile?.role === "super_admin") && (
                  <DropdownItem
                    key="creator_dashboard"
                    startContent={
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className={iconClasses}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M3 12h18M12 3v18" />
                      </svg>
                    }
                  >
                    <Link
                      href="/creator/dashboard"
                      className="w-full h-full block text-red-400"
                    >
                      Creator Dashboard
                    </Link>
                  </DropdownItem>
                )}
                {rolePermissions.canBroadcast && (
                  <DropdownItem
                    key="admin"
                    startContent={
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className={iconClasses}
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path d="M3 12h18" />
                        <path d="M12 3v18" />
                      </svg>
                    }
                  >
                    <Link href="/admin" className="w-full h-full block">
                      Admin Console
                    </Link>
                  </DropdownItem>
                )}
                <DropdownItem
                  key="profile"
                  startContent={<ProfileIcon className={iconClasses} />}
                >
                  <Link href={`/profile`} className="w-full h-full block">
                    My Profile
                  </Link>
                </DropdownItem>
                <DropdownItem
                  key="help_and_feedback"
                  onPress={onOpen}
                  startContent={<FeedbackIcon className={iconClasses} />}
                >
                  Help & Feedback
                </DropdownItem>
                <DropdownItem
                  key="settings"
                  startContent={<SettingsIcon className={iconClasses} />}
                >
                  <Link href={`/settings`} className="w-full h-full block">
                    Settings
                  </Link>
                </DropdownItem>
                <DropdownItem
                  key="economy"
                  startContent={
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className={iconClasses}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M13 2 4 14h7l-1 8 10-12h-7l0-8z" />
                    </svg>
                  }
                >
                  <Link href={`/economy`} className="w-full h-full block">
                    Daily Quests
                  </Link>
                </DropdownItem>
                <DropdownItem
                  key="logout"
                  color="danger"
                  startContent={<LogoutIcon className={iconClasses} />}
                >
                  <button
                    className="font-semibold outline-none border-none w-full h-full block text-left"
                    onClick={handleSignOut}
                  >
                    Log Out
                  </button>
                </DropdownItem>
              </DropdownMenu>
            ) : (
              <DropdownMenu aria-label="Profile Actions" variant="flat">
                <DropdownItem
                  key="notlogprofile"
                  onPress={openAuthModal}
                  startContent={<LoginIcon className={iconClasses} />}
                >
                  <span className="font-semibold">Sign In</span>
                </DropdownItem>
                <DropdownItem
                  key="notloghelp_and_feedback"
                  onPress={onOpen}
                  startContent={<FeedbackIcon className={iconClasses} />}
                >
                  Help & Feedback
                </DropdownItem>
                <DropdownItem
                  key="settings"
                  startContent={<SettingsIcon className={iconClasses} />}
                >
                  <Link href={`/settings`} className="w-full h-full block">
                    Settings
                  </Link>
                </DropdownItem>
                <DropdownItem
                  key="economy"
                  startContent={
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      className={iconClasses}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M13 2 4 14h7l-1 8 10-12h-7l0-8z" />
                    </svg>
                  }
                >
                  <Link href={`/economy`} className="w-full h-full block">
                    Daily Quests
                  </Link>
                </DropdownItem>
              </DropdownMenu>
            )}
          </Dropdown>
          <Feedbackform
            isOpen={isOpen}
            onOpen={onOpen}
            onOpenChange={onOpenChange}
          />
        </div>
      </motion.nav>

      <AnimatePresence>
        {showNotifications && (
          <NotificationPanel
            user={user}
            userProfile={userProfile}
            onClose={() => setShowNotifications(false)}
            notificationType={notificationType}
            onUpdateReadRequests={() => setAdminReadTrigger(prev => prev + 1)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {desktopMenuOpen && (
          <>
            <motion.button
              aria-label="Close desktop menu overlay"
              className={styles.desktopMenuBackdrop}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setDesktopMenuOpen(false)}
            />

            <motion.aside
              ref={desktopMenuRef}
              className={styles.desktopMenuPanel}
              initial={{ x: -34, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -34, opacity: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              <div className={styles.desktopMenuScrollArea}>
                <div className={styles.desktopMenuTopCard}>
                  <span className={styles.desktopMenuTopIcon}>
                    <Image
                      src={BRAND_TILE_ICON_SRC}
                      alt="Aniflix app icon"
                      width={42}
                      height={42}
                      className={styles.desktopMenuTopIconImage}
                    />
                  </span>
                  <div>
                    <p className={styles.desktopMenuTopTitle}>Aniflix</p>
                    <p className={styles.desktopMenuTopSub}>Platform</p>
                  </div>
                </div>

                <div className={styles.desktopMenuList}>
                  {desktopMenuItems.map((item) => (
                    <Link
                      key={item.key}
                      href={item.href}
                      onClick={() => setDesktopMenuOpen(false)}
                      className={[
                        styles.desktopMenuItem,
                        isDesktopItemActive(item)
                          ? styles.desktopMenuItemActive
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {item.icon}
                      <span className={styles.desktopMenuItemLabel}>
                        {item.label}
                      </span>
                    </Link>
                  ))}
                </div>

                {isHomePage && (
                  <button
                    type="button"
                    onClick={launchHomeLayout}
                    className={styles.desktopMenuHomeLayoutCard}
                  >
                    <span className={styles.desktopMenuHomeLayoutIcon}>
                      <LayoutGrid
                        className={styles.desktopMenuHomeLayoutIconSvg}
                      />
                    </span>
                    <span className={styles.desktopMenuHomeLayoutText}>
                      <span className={styles.desktopMenuHomeLayoutTitle}>
                        Home Layout
                      </span>
                      <span className={styles.desktopMenuHomeLayoutSub}>
                        Default and custom order controls
                      </span>
                    </span>
                    <span className={styles.desktopMenuHomeLayoutArrow}>
                      Open
                    </span>
                  </button>
                )}
              </div>

              <div className={styles.desktopMenuBottomCard}>
                <Avatar
                  isBordered
                  className="w-[40px] h-[40px]"
                  color="primary"
                  name={userProfile?.username || user?.displayName || "Guest"}
                  src={
                    userProfile?.avatarURL ||
                    user?.photoURL ||
                    "https://iili.io/fiPveqJ.md.jpg"
                  }
                />
                <div className={styles.desktopMenuBottomText}>
                  <p>
                    {user
                      ? userProfile?.username || user?.displayName || "User"
                      : "Guest"}
                  </p>
                  <span>
                    {user ? user?.email || "Signed in" : "Not signed in"}
                  </span>
                </div>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

export default Navbarcomponent;
