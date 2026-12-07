ARG BASE_IMAGE
FROM ${BASE_IMAGE}
ARG ATLAS_UID
ARG ATLAS_GID
RUN dnf install -y sudo shadow-utils git ca-certificates which findutils procps-ng util-linux \
      xorg-x11-server-Xvfb xorg-x11-xauth dbus-x11 gtk3 nss alsa-lib at-spi2-atk \
      libX11-xcb libXcomposite libXdamage libXrandr mesa-libgbm libdrm libxkbcommon cups-libs libXScrnSaver \
      unzip tar gzip bzip2 && \
    groupadd --gid ${ATLAS_GID} atlas && \
    useradd --uid ${ATLAS_UID} --gid ${ATLAS_GID} --create-home --shell /bin/bash atlas && \
    printf 'atlas ALL=(root) NOPASSWD: /usr/bin/dnf, /usr/bin/rpm\n' > /etc/sudoers.d/atlas-native-install && \
    chmod 0440 /etc/sudoers.d/atlas-native-install && \
    dnf clean all
USER atlas
ENV LANG=C.UTF-8
