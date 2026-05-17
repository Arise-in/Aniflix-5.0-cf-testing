"use client";

import React from "react";
import styles from "./AIPage.module.css";

export default function UserMessage({ content, imageUrl }) {
  return (
    <div className="flex justify-end">
      <div className="flex max-w-[88%] flex-col items-end gap-2 md:max-w-[72%]">
        {imageUrl ? (
          <div
            className={`${styles.shellSurface} overflow-hidden rounded-[1.2rem]`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt="User attachment"
              className="h-[180px] w-[180px] object-cover md:h-[220px] md:w-[220px]"
            />
          </div>
        ) : null}
        {content ? (
          <div className={styles.userBubble}>
            <p className="text-sm leading-relaxed md:text-[15px]">{content}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
