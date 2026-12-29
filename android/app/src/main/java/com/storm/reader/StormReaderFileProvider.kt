package com.storm.reader

import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import java.io.File
import java.io.FileNotFoundException

class StormReaderFileProvider : ContentProvider() {

    companion object {
        private fun candidateRoots(context: Context): List<File> = listOfNotNull(
            File(Environment.getExternalStorageDirectory(), "STORM READER"),
            File(context.filesDir, "storm_reader_fallback"),
            context.filesDir,
            context.cacheDir,
            context.externalCacheDir
        )

        fun getUriForFile(context: Context, file: File): Uri {
            val authority = "${context.packageName}.provider"
            var rel = file.name
            try {
                val canon = file.canonicalPath
                for (root in candidateRoots(context)) {
                    val rc = root.canonicalPath
                    if (canon.startsWith(rc + File.separator)) {
                        rel = canon.substring(rc.length + 1).replace(File.separatorChar, '/')
                        break
                    }
                }
            } catch (e: Exception) {
                android.util.Log.d("StormReader", "Ignored non-fatal error: ${e.message}")
            }
            val b = Uri.Builder()
                .scheme("content")
                .authority(authority)
                .appendPath("files")
            for (seg in rel.split('/')) {
                if (seg.isNotBlank() && seg != "." && seg != "..") {
                    b.appendPath(seg)
                }
            }
            return b.build()
        }

        private fun resolveFile(context: Context, uri: Uri): File? {
            val segs = uri.pathSegments.drop(1)
            if (segs.isEmpty()) return null
            for (s in segs) {
                if (s.isBlank() || s == "." || s == ".." || s.contains('/') || s.contains('\\')) return null
            }
            val rel = segs.joinToString(File.separator)
            val roots = candidateRoots(context)
            // First pass: exact relative path match under any allowed root
            for (root in roots) {
                try {
                    val rc = root.canonicalPath
                    val cand = File(root, rel)
                    val cc = cand.canonicalPath
                    if (cc.startsWith(rc + File.separator) && cand.exists() && cand.isFile) {
                        return cand
                    }
                } catch (e: Exception) {
                    android.util.Log.d("StormReader", "Ignored non-fatal error: ${e.message}")
                }
            }
            // Second pass: known subdirectories & flat fallback
            val subdirs = listOf("exports", "backups", "updates", "books", "covers")
            val leaf = segs.last()
            for (root in roots) {
                try {
                    val rc = root.canonicalPath
                    for (sub in subdirs) {
                        val subCand = File(File(root, sub), leaf)
                        val sc = subCand.canonicalPath
                        if (sc.startsWith(rc + File.separator) && subCand.exists() && subCand.isFile) {
                            return subCand
                        }
                    }
                    // Flat unscoped fallback intentionally omitted to prevent cross-subdir collisions
                } catch (e: Exception) {
                    android.util.Log.d("StormReader", "Ignored non-fatal error: ${e.message}")
                }
            }
            return null
        }

        private fun mimeForName(name: String): String {
            val low = name.lowercase()
            return when {
                low.endsWith(".apk") -> "application/vnd.android.package-archive"
                low.endsWith(".png") -> "image/png"
                low.endsWith(".jpg") || low.endsWith(".jpeg") -> "image/jpeg"
                low.endsWith(".csv") -> "text/csv"
                low.endsWith(".json") -> "application/json"
                low.endsWith(".md") -> "text/markdown"
                low.endsWith(".zip") -> "application/zip"
                low.endsWith(".pdf") -> "application/pdf"
                low.endsWith(".epub") -> "application/epub+zip"
                else -> "application/octet-stream"
            }
        }
    }

    override fun onCreate(): Boolean = true

    override fun query(
        uri: Uri,
        projection: Array<out String>?,
        selection: String?,
        selectionArgs: Array<out String>?,
        sortOrder: String?
    ): Cursor {
        val ctx = context ?: return MatrixCursor(arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE))
        val file = resolveFile(ctx, uri)
        val cols = projection ?: arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE)
        val cursor = MatrixCursor(cols, 1)
        val row = cursor.newRow()
        for (col in cols) {
            when (col) {
                OpenableColumns.DISPLAY_NAME -> row.add(file?.name ?: uri.lastPathSegment ?: "file")
                OpenableColumns.SIZE -> row.add(file?.length() ?: 0L)
                else -> row.add(null)
            }
        }
        return cursor
    }

    override fun getType(uri: Uri): String = mimeForName(uri.lastPathSegment ?: "")

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        val ctx = context ?: throw FileNotFoundException("No context")
        val file = resolveFile(ctx, uri) ?: throw FileNotFoundException("File not found: $uri")
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?): Int = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?): Int = 0
}
