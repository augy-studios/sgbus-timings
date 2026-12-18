# R8's rules for the watch app (build.gradle, release). The libraries bring their own, and
# Android keeps what the manifest names (the activity, services, the tile, the complication and
# the receivers) by itself. The app finds nothing by reflection or by name, so there's nothing
# of its own to keep yet. Add a rule here when that changes, and check it on a release build.

# Readable line numbers in the watch's crash reports, with the source file's name hidden.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
