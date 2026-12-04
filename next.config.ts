import type { NextConfig } from "next";

const configuracion: NextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  serverExternalPackages: ["@libsql/client", "libsql", "exceljs", "nodemailer"],
  turbopack: {},
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = [
        ...(config.externals || []),
        "@libsql/client",
        "libsql",
        "exceljs",
        "nodemailer",
      ];
    }
    return config;
  },
};

export default configuracion;
