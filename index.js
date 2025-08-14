const express = require("express");
const puppeteer = require("puppeteer-extra");
const StealthPlugin = require("puppeteer-extra-plugin-stealth");
const fs = require("fs");

puppeteer.use(StealthPlugin());

const app = express();

app.get("/screenshot", async (req, res) => {
  const url = req.query.url;
  const ratio = req.query.ratio || "16:9";

  if (!url) return res.status(400).send("No URL provided");

  try {
    const browser = await puppeteer.launch({
      headless: "new",
      args: ["--no-sandbox", "--disable-setuid-sandbox"]
    });
    const page = await browser.newPage();

    // Загружаем cookies, если есть
    if (fs.existsSync("cookies.json")) {
      try {
        const cookies = JSON.parse(fs.readFileSync("cookies.json", "utf8"));
        await page.setCookie(...cookies);
        console.log("✅ Cookies loaded");
      } catch (e) {
        console.error("⚠️ Error loading cookies.json:", e);
      }
    }

    // User-Agent и заголовки
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
      "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    );
    await page.setExtraHTTPHeaders({
      "Accept-Language": "en-US,en;q=0.9"
    });

    // Устанавливаем размер экрана
    if (ratio === "16:9") {
      await page.setViewport({ width: 1920, height: 1080 });
    } else if (ratio === "9:16") {
      await page.setViewport({ width: 1080, height: 1920 });
    } else {
      await page.setViewport({ width: 1920, height: 1080 });
    }

    // Переходим на страницу
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 0 });

    // Даём время на подгрузку
    await page.waitForTimeout(3000);

    // Проверка: GitHub 404 через DOM
    const blankslate = await page.$(".blankslate");
    if (blankslate) {
      console.log(`❌ Repo not found: ${url}`);
      await browser.close();
      return res.status(404).send("Repo not found");
    }

    // Пытаемся найти README
    let screenshots = [];
    try {
      await page.waitForSelector("#readme", { timeout: 5000 });
      const readmeElement = await page.$("#readme");
      const boundingBox = await readmeElement.boundingBox();
      const viewHeight = page.viewport().height;

      // Делаем до 3 скринов
      for (let i = 0; i < 3; i++) {
        if (i * viewHeight >= boundingBox.height) break;
        await page.evaluate(scrollY => window.scrollTo(0, scrollY), boundingBox.y + i * viewHeight);
        await page.waitForTimeout(500);
        const shot = await page.screenshot();
        screenshots.push(shot);
      }
    } catch {
      console.log("⚠️ README not found, full page screenshot");
      const fullShot = await page.screenshot({ fullPage: true });
      screenshots.push(fullShot);
    }

    await browser.close();

    // Отправляем один или несколько скринов
    if (screenshots.length === 1) {
      res.set("Content-Type", "image/png");
      return res.send(screenshots[0]);
    } else {
      const archiver = require("archiver");
      res.attachment("screenshots.zip");
      const archive = archiver("zip");
      archive.pipe(res);
      screenshots.forEach((img, idx) => {
        archive.append(img, { name: `screenshot_${idx + 1}.png` });
      });
      archive.finalize();
    }

  } catch (error) {
    res.status(500).send(error.toString());
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`📸 Screenshot API running on port ${port}`);
});
