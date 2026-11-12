#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

static int fail(const char *message) {
  fprintf(stderr, "positronic deployment authority: %s\n", message);
  return 78;
}

int main(int argc, char **argv) {
  if (argc < 5 || strcmp(argv[1], "--key") || strcmp(argv[3], "--"))
    return fail("invalid launcher arguments");

  int descriptor = open(argv[2], O_RDONLY | O_CLOEXEC | O_NOFOLLOW | O_NONBLOCK);
  if (descriptor < 0) return fail("cannot open authority key");

  struct stat info;
  if (fstat(descriptor, &info) || !S_ISREG(info.st_mode) || info.st_uid != geteuid() ||
      (info.st_mode & 0077) || info.st_nlink != 1 || info.st_size < 1 || info.st_size > 4096) {
    close(descriptor);
    return fail("authority key must be a private owner-controlled regular file");
  }

  int flags = fcntl(descriptor, F_GETFD);
  if (flags < 0 || fcntl(descriptor, F_SETFD, flags & ~FD_CLOEXEC)) {
    close(descriptor);
    return fail("cannot pass authority descriptor");
  }

  char descriptor_value[32];
  char owner_value[32];
  snprintf(descriptor_value, sizeof(descriptor_value), "%d", descriptor);
  snprintf(owner_value, sizeof(owner_value), "%ld", (long)getpid());
  if (setenv("POSITRONIC_DEPLOYMENT_AUTHORITY_FD", descriptor_value, 1) ||
      setenv("POSITRONIC_DEPLOYMENT_AUTHORITY_PID", owner_value, 1) ||
      unsetenv("POSITRONIC_DEPLOYMENT_AUTHORITY_KEY_FILE")) {
    close(descriptor);
    return fail("cannot prepare authority environment");
  }

  execvp(argv[4], &argv[4]);
  close(descriptor);
  return fail(errno == ENOENT ? "server executable is unavailable" : "cannot execute server");
}
