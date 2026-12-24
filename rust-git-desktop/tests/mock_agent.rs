//! Standalone test helper. It accepts only the synthetic review and delivery fixtures.
use std::{
    env, fs,
    io::{self, Read},
    path::PathBuf,
    time::{Duration, Instant},
};

fn main() {
    let home = PathBuf::from(env::var_os("RUSTGIT_TEST_HOME").unwrap());
    assert!(home.starts_with(env::temp_dir()));
    assert_eq!(env::current_dir().unwrap().read_dir().unwrap().count(), 0);
    let args: Vec<_> = env::args().skip(1).collect();
    if args[0] == "exec" {
        assert!(args.iter().any(|a| a == "--ephemeral"));
        assert!(args.iter().any(|a| a == "read-only"));
        assert_eq!(args.last().unwrap(), "-");
    } else {
        assert_eq!(args[0], "-p");
        assert!(args.iter().any(|a| a == "--no-session-persistence"));
        assert!(args.windows(2).any(|args| args == ["--tools", ""]));
    }
    let mut input = String::new();
    io::stdin().read_to_string(&mut input).unwrap();
    let scenario = fs::read_to_string(home.join("scenario")).unwrap();
    let planning = input.contains("Return ONLY a JSON array");
    assert!(!input.contains("{{stats}}") && !input.contains("{{files}}"));
    if scenario == "delivery-split" {
        assert!(input.contains("3 个文件，新增 36 行，删除 2 行"));
        assert!(input.contains("SampleList.tsx"));
        assert!(!input.contains(r#"File: "src/services/review.ts""#));
        println!("仅调整样本页面和组件");
        return;
    }
    if matches!(
        scenario.as_str(),
        "delivery-plan"
            | "delivery-interrupted"
            | "delivery-resume-env"
            | "delivery-resume-package"
    ) && !planning
    {
        assert!(input.contains("type(scope)") && !input.contains(".openidea"));
        assert!(!input.contains("保留独立的单条说明"));
        if input.contains("SampleList.tsx") {
            assert!(!scenario.starts_with("delivery-resume"));
            assert!(input.contains("4 个文件，新增 42 行，删除 4 行"));
            assert!(!input.contains(".env.test") && !input.contains("package.json"));
            assert!(!input.contains("local_test_only"));
            println!("实现样本列表");
        } else if input.contains(".env.test") {
            assert_ne!(scenario, "delivery-resume-package");
            assert!(
                input.contains("1 个文件，新增 2 行，删除 1 行")
                    && input.contains("local_test_only")
            );
            assert!(!input.contains("src/") && !input.contains("package.json"));
            if scenario == "delivery-interrupted" {
                std::process::exit(1)
            }
            println!("更改测试环境");
        } else {
            assert_ne!(scenario, "delivery-resume-env");
            assert!(
                input.contains("package.json") && input.contains("1 个文件，新增 2 行，删除 2 行")
            );
            assert!(!input.contains("src/") && !input.contains("local_test_only"));
            println!("更新应用和依赖");
        }
        return;
    }
    if matches!(scenario.as_str(), "plan" | "plan-retry") && !planning {
        assert!(input.contains("1 个文件") && input.contains("type(scope)"));
        if input.contains("src/review.ts") {
            assert_eq!(scenario, "plan", "the completed group must not be resent");
            assert!(!input.contains("src/new.ts"));
            println!("改进审核排序");
        } else {
            assert!(input.contains("src/new.ts") && !input.contains("src/review.ts"));
            fs::File::create_new(home.join(format!("{scenario}-second.started"))).unwrap();
            let gate = home.join("plan-second.release");
            let deadline = Instant::now() + Duration::from_secs(30);
            while !gate.exists() {
                assert!(Instant::now() < deadline, "second group was never released");
                std::thread::sleep(Duration::from_millis(25));
            }
            println!("加入样本");
        }
        return;
    }
    if scenario.starts_with("delivery-") {
        assert!(input.contains("SampleList.tsx") && input.contains("src/services/review.ts"));
        assert!(!input.contains(".openidea") && !input.contains("unselected_editor_setting"));
        if matches!(scenario.as_str(), "delivery-normal" | "delivery-aggregate") {
            assert!(input.contains("6 个文件，新增 46 行，删除 7 行"));
            assert!(input.contains("local_test_only") && input.contains("package.json"));
            if scenario == "delivery-normal" {
                assert!(input.contains("type(scope)"));
                println!("feat(review-rule): 完善样本列表展示与删除交互");
            } else {
                assert!(input.contains("首行概括"));
                println!("交付审核规则样本列表\n\n- 完善页面与接口\n- 修改环境\n- 更新依赖");
            }
        } else if scenario == "delivery-source" {
            assert!(input.contains("4 个文件，新增 42 行，删除 4 行"));
            assert!(!input.contains(".env.test") && !input.contains("package.json"));
            assert!(!input.contains("local_test_only"));
            assert!(
                input.contains("review-rule/index.tsx") && input.contains("review-rule/index.less")
            );
            println!("完善审核规则的样本列表");
        } else {
            assert!(input.contains("6 个文件，新增 46 行，删除 7 行"));
            assert!(input.contains("Return ONLY a JSON array"));
            let plan = r#"[{"paths":["src/pages/review-rule/index.tsx","src/pages/review-rule/index.less","src/services/review.ts","src/pages/review-rule/SampleList.tsx"],"reason":"页面、样式、接口和新组件共同完成样本列表"},{"paths":[".env.test"],"reason":"测试环境配置需要单独核对"},{"paths":["package.json"],"reason":"版本信息与依赖一起变更"}]"#;
            let response = match scenario.as_str() {
                "delivery-missing" => plan.replace(",\"src/services/review.ts\"", ""),
                "delivery-duplicate" => {
                    plan.replace("\".env.test\"", "\".env.test\",\".env.test\"")
                }
                "delivery-foreign" => plan.replace("\".env.test\"", "\".openidea/.gitignore\""),
                "delivery-plan" => plan.into(),
                _ => panic!("unknown fixture"),
            };
            println!("{response}");
        }
        return;
    }
    if scenario == "single-cancel" {
        assert!(input.contains("src/new.ts") && !input.contains("src/review.ts"));
    } else if scenario == "single-batch" {
        assert!(input.contains("src/review.ts") && !input.contains("src/new.ts"));
        assert!(input.contains("1 个文件") && input.contains("active.sort"));
    } else {
        assert!(input.contains("src/review.ts") && input.contains("src/new.ts"));
    }
    assert!(!input.contains("config.json") && !input.contains("README.md"));
    assert!(!input.contains("原手写说明"));
    match scenario.as_str() {
        "aggregate" => {
            assert!(input.contains("首行概括"));
            println!("整理审核工作台\n\n- 更新排序\n- 增加样本");
        }
        "plan" => {
            assert!(input.contains("Return ONLY a JSON array"));
            assert!(input.contains("Keep related tests and docs"));
            println!(
                "{}",
                r#"[{"paths":["src/review.ts"],"reason":"审核排序逻辑"},{"paths":["src/new.ts"],"reason":"新样本"}]"#
            );
        }
        "single-batch" => println!("分别生成的排序说明"),
        "timeout" | "single-cancel" => std::thread::sleep(Duration::from_secs(20)),
        "fail" => std::process::exit(2),
        "message" => {
            assert!(input.contains("active.sort"));
            println!("完善样本排序")
        }
        _ => std::process::exit(3),
    }
}
